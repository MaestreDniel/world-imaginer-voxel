/**
 * The sim worker's message handler (SP5a spec §2.1, D17), as `taskHandler.ts` is the pool worker's: no DOM and no worker
 * globals, so Node tests drive it directly and `sim.worker.ts` wires it to the worker's port. It owns the session's
 * DiffStore (§2.4) and the edit scratch, and answers each message in the order it comes:
 * - `attach`: attaches the page's shared store as thread 15 (`SIM_THREAD`), once; a repeat with the same store id and
 *   thread is answered `attached` again, anything else is BAD_MESSAGE (as the pool's workers, SP4b spec §2.8);
 * - `edits`: `applyEdits` over the attached store (NOT_ATTACHED before the attach), clocked by `performance.now`, a
 *   packed batch unpacked first (`unpackEdits`, SP5c D28's lever 1),
 *   answered `edited` with its arrays transferred; a refusal (`StoreFull` included, as `'full'`) is a result, not an error;
 * - `diff`: the DiffStore's entries of the column (`readDiff`), transferred; zero-length arrays when it holds none;
 * - `copy` (SP5c spec §3.3, D22): `readVolume` over the attached store (NOT_ATTACHED before the attach), answered
 *   `copied` with its buffers transferred; a box outside the world is answered `why: 'outside'`, never an `error`.
 * A message the guard refuses is BAD_MESSAGE, with nothing written. Any throw out of the pipeline is an `error` reply
 * carrying the message's id: STORE_CORRUPT for `StoreCorrupt` (a pool lock held by a failed thread), INTERNAL otherwise;
 * the page treats either as the sim's failure (§2.1). Any `error` reply latches the handler: the page has then released
 * every sim pin and marked thread 15 dead, so each later `edits` (one already queued before the page terminated the
 * worker) is answered INTERNAL with nothing written; `attach`, `diff` and `copy` answer as before, since none writes
 * the store. `applyEdits` runs inside its own read section, and the writes it retires wait in this thread's limbo, which
 * `drain` frees; the shell drains after each reply and every `SIM_DRAIN_MS` while entries are left.
 *
 * SP5b (spec §3.3, D18, D19, D22): the handler answers through `post` (`handle(m, post)`), so a reply can wait for a
 * transaction. `attach`, `edits` and `diff` post at once, as above. `load` opens the world's KV (`o.openKV(db)`), reads
 * every `diffs` record of the world in one key-range read, decodes each (a record that fails is skipped and counted),
 * keeps its fluid ticks whatever its header genKey (SP7f spec §9), remaps it to today's ids when the stored table is not
 * today's or a prefix of it (an unknown state → air, counted), and, with `rewrite` (sent for a stored state table or a
 * stored schema number that differs from today's; the number: SP7e spec §12.1), writes in one transaction `worlds`
 * and, for such a table, every column re-encoded under today's ids (each keeping its header genKey and its ticks), the
 * history (a whole write), and the deletes of the skipped records
 * (still under the old table's ids); only then does it fill the DiffStore (`setColumn`, nothing dirty; a tick-only
 * column adds no entry) and the engine (`loadTicks`, each column's ticks parked until the first `view`'s disc
 * sorts them, SP7c §7, §8.1), and post `loaded`. A KV open or read failure, or a rewrite write that does not complete
 * (ruling P3), is an INTERNAL `error`, with nothing in the DiffStore. From a `load`'s arrival until it settles every
 * later message waits, in arrival order; a second `load` is BAD_MESSAGE. The load's `flushSeq`, genKey (a `Hash64`)
 * and `updated` are kept for the flush.
 *
 * `flush` (spec §3.2, D18): with none in flight its synchronous part (`flushSyncPart`) runs at once: the dirty-column
 * set is taken, each column encoded under the header genKey with its ticks when it holds entries or ticks (SP7c §5.5,
 * §8.1; else its key deleted), and `state` with `flushSeq` = the last committed + 1, the history when given and a
 * pending `record` go in one `write`. The history is the page's `HistoryWrite` (SP5c spec §5, D28's lever 3):
 * `historyOps` puts the steps it carries (those the page does not know to be stored) under `[worldId, id]` in
 * `historySteps`, deletes every other id's record and puts the index in `history`, so the sim keeps no history of its
 * own and never rewrites a stored step. One flush is in flight
 * at a time: a later one waits, and a newer one replaces it (its state is newer; the waiting history is
 * kept unless the newer one carries one), answering every replaced id with its outcome (ruling P4). On `complete` the
 * flush's `flushSeq` and `updated` become the last committed; on `abort` or `closed` the taken columns are marked dirty
 * again and the history and the `record` stay pending unless newer ones arrived. An edit handled while the write is out
 * marks its column again, so the next flush carries it. `record` (no reply) waits for the next flush, and its genKey
 * heads every column encoded from then on (D21). A latched handler never flushes: a `flush` is INTERNAL and a `record`
 * is dropped; with no world loaded either is BAD_MESSAGE.
 *
 * `backup` (spec §3.6, D11, D26): a flush whose write also holds the copy. Its flush part is the pending flush (the dirty
 * columns, the pending history and `record`) with the backup's state and whole history; then, under `newId`, `newWorld`,
 * the state with `updated` the last committed one (`load`'s until a write commits) and the history, and every column of
 * the DiffStore or with ticks encoded under the header genKey with its ticks (D19; SP7c §5.5), all in one `write`. It
 * is queued as a flush is: behind the one in flight, its state and history replacing a queued flush's, which it absorbs
 * (a flush arriving after it updates only the flush part's); its `flushSeq` is the last committed + 1 when it runs. On
 * `complete` the flush part commits as a flush's, and the absorbed flushes are answered with its outcome (ruling P4);
 * on `abort` or `closed` the flush part is merged back as an aborted flush's, the copy is not written, and `backedUp`
 * names the KV's error (`'closed'` for a closed connection). The backup's history is a whole write (every step's
 * record), stored under the world's id and under `newId`.
 *
 * SP7c (spec §4.4, §4.5, §5.1; D21, D23, D29, Spec correction 3): the water's tick engine and its loop.
 * - **At `attach`** the handler builds the engine, since edits apply and schedule before the first `simResume`, so it
 *   exists from here on: the permanence classifier over the store's retained protos (`hasProto` the store's presence
 *   test) and generated values, whose column sample answers null until a generator context exists; the store-backed
 *   world (`createStoreSimAccess`) over the session's DiffStore and the edit scratch; the engine (`createFluidSim`) with
 *   the classifier's `classOf`, `lacked`, `tickReady`, `openWater` and `drop`, and its `prepare` (inside a read section
 *   of its own) and `ready` for the held tick (§2.3, Task 40a); and its loop (`createSimLoop`) on the handler's clock
 *   (`clock`, default the real timers), each tick taking the store's headroom (`reserve`).
 * - **`simResume {seedText, params}`** (no reply): the params checked as a pool's `configure` (`checkParams` over the
 *   schema, then the trees); refused, a BAD_PARAMS `error` (`jobId` null), which latches. Else the generator context is
 *   built from them and its column sampler set (D29), and the loop may run (`wake`). The first one also drops every
 *   class cache (`dropAll`) and keeps the ticks a load gave the engine. A **`simPause`** (no reply: the loop stopped)
 *   is a terrain Apply's (§8.3, D27, D40; SP7e spec §12.4): once a `simResume` was accepted, the open step committed,
 *   then every pending and parked tick and the kept drain grids dropped at once (`dropAllTicks`), every class dropped
 *   and "unknown" until the resume (`Permanence.close`), and every column that held ticks marked dirty, so the next
 *   flush rewrites it without them (its entries stay; a column left with neither is deleted) and restoring the old
 *   params cannot bring them back. The `simResume` after it opens the classes over the new sampler and drops nothing:
 *   the ticks there by then are of edits made on the new terrain (a column takes them as soon as its 3 × 3 is back),
 *   and with none nothing moves until an edit. A pause before the first `simResume` drops nothing (no old class, and
 *   the loaded ticks wait for it). A `simResume` with no `simPause` since the last rebuilds the context and drops
 *   nothing. The loop never arms a timer before the first `simResume`, while paused, after a latch or after `stop()`,
 *   so a handler that never receives one (every user before the page posts it) runs no timer.
 *   **`view`** (§5.1, §7, D9): between ticks, the engine's disc set
 *   (`setDisc`: every pending entry outside the new disc parks at once with its remaining delay, and every entry popped
 *   outside it parks, so no tick writes outside the disc's 3 × 3, the page's `simHoldSet`), the loop woken (parked ticks
 *   may now lie inside it), then `viewed {seq}` at once, after any pending `ticked` (D23): the page releases the holds
 *   the new disc no longer needs only on it. The sim worker never sees a Publish, and the loop has no wake rule of its
 *   own for one: while a parked column lies inside the disc the engine's `nextDue` keeps it ticking, so that column
 *   resumes within one tick of being Published (§4.4); with neither the heap nor a parked column inside the disc holding
 *   work it sleeps, until the first timer of drying if there is one. NOT_ATTACHED before the attach.
 * - **Scheduling** (§6.1, D12; SP7f spec §7.4; `applyEdits`' hooks): an accepted batch's `written(b)`, once with the
 *   voxels whose value changed, a click's or a tool's (paste, cut, move) alike, is the engine's `editedBatch`: it
 *   invalidates the kept drain grids that read them and, where fluid is near and nowhere else (SP7e spec §6.2),
 *   schedules a voxel, its 6 neighbours and, when the edit opened or closed the voxel or moved a source there, the sides
 *   of the water whose drop search reads it, at the next water step on the 5-tick grid (the engine's default delay,
 *   `waterStepDelay`; rulings R55, R59), straight into the engine (it exists from `attach`, so an edit before the first
 *   `simResume` waits there for it), marking their columns dirty at once (the engine's `markDirty` reports with its next
 *   tick, which may not come before a flush); then the loop wakes. While the loop sleeps until a timer of drying (SP7e
 *   spec §7.3) `simTick` stands still, so an edit batch, a `view`, a flush and a load wake it first too: what they
 *   schedule, park, save or load counts from the tick the clock shows.
 *   `standingClass(x, y, z)` (SP7e spec §6.4: whether the sea comes back into a voxel that a click's break empties, or
 *   endless lava into one that a click or a tool does) is the classifier's `classOf`: `CLASS_MISSING` before the first
 *   `simResume` and over an Apply's pause, when such a voxel of the sea is left dry and one of a lava pool refuses its
 *   batch (`'regenerating'`), a spring's own voxel aside.
 *   `currentClass(x, y, z)` (§6.4, D6: the empty bucket's take) is `voxelClass` over the store's value and generated
 *   value (under ice the water it froze, `underIce`) with the classifier's `classOf`, absent before the first
 *   `simResume` (a take then removes, as before SP7c); over an Apply's pause it stays, answering `CLASS_MISSING` for
 *   untouched water and lava, so a take there is refused.
 * - **Steps** (§4.2; rulings R59, the user's O2): the engine commits a step's writes once, when the step closes, so the
 *   store and the page see whole steps, but for one of lava's, committed over its ticks (SP7e spec §9.6), which stays
 *   open to its end all the same. No save and no disc change may meet a step's staged writes, so a message that
 *   would is settled against an open step one of two ways (Task 45h's review I1):
 *   - **It waits for the step's commit** (at most the step's ticks, ≤ 200 ms): the autosave timer's flush
 *     (`atStepEnd`), a backup, a `view` and a `record` arriving behind one of them wait in arrival order and run when
 *     the step closes, right after its commit is folded into the pending post (so `viewed` and `flushed` follow it,
 *     D23). So a draining flood's periodic saves and the camera's column crossings never split a step: the run does not
 *     depend on when they arrive. A step still open after `REVEAL_TICKS_WATER` loop ticks since the first waiter (held
 *     ticks, or a full store's ticks, keep it open) is committed then, so no wait is longer.
 *   - **It commits the step first** (`closeStep`), its commit folded into the pending post at once (so the reply that
 *     follows posts it first, D23), then runs the waiting messages, then itself: an edit batch (an edit is never
 *     overwritten by a later commit, and its reply is not delayed), a flush without `atStepEnd` (hide, close, leave:
 *     the page may not wait) and a `simPause` (an Apply's refill never meets staged writes, §8.3).
 *   So every save lies between whole steps (conservation, and the reload's exact phase, R-b), and a step's writes land
 *   while the old disc's holds keep their columns (§5.2). `attach`, `diff`, `copy` and `simResume` neither wait nor
 *   commit. A throw
 *   out of a commit latches as a tick's does, and a latch runs the waiting messages at once (each answered as after a
 *   latch: a flush or backup INTERNAL, a `view` `viewed` with no disc change). `stop()` commits nothing and drops the
 *   waiting messages: no store write after it (the page flushes before it leaves, which closed the step).
 * - **`ticked`** (unsolicited): each tick's commit (`takeCommitted`) is folded into the pending post: `dirty` a set of
 *   colKeys, and each touched column's `diffs.has` as it was before its first change since the last post, from which
 *   the entry changes are read at post time (a column whose entries came and went in between is in neither set). The
 *   post goes at once when at least `SIM_POST_MS` passed since the last one, else one timer posts it when they have.
 *   Its figures: the ticks run since the last post, the busy ticks' p95 over the last 2,000 ms of the clock (a busy
 *   tick: `updates` > 0, or held, whose search's time counts in the p95, §2.3; Task 42), the most updates of a tick
 *   since the last post (a held tick's 0 not shown) and the most deferrals of a run tick since then (rulings R59 (f): a
 *   post follows a step's commit, so it shows the step's peak, not its last tick's 0), each the last post's when no
 *   such tick ran since (a quiet or nothing-due tick ends the window, its values kept; rulings R62, R65), the parked
 *   entries now and the loop's effective TPS.
 *   **The queue's end** (SP7e spec §14): `edited` and `ticked` carry the queue's count (`pending`). The ticks that run a
 *   queue down may change nothing, so once a message went out with a count above 0, the tick that leaves the queue empty
 *   posts one more `ticked` by the same rule, with no column in it if nothing changed. A queue the page was never told of
 *   (a load's ticks) ends unsaid; so does one that a `simPause` drops, as no tick follows: the next message carries the
 *   count.
 * - **Order** (D23): every message first posts any pending `ticked`, then runs, and every reply is preceded by one too,
 *   so the page applies entry changes in the order the sim made them. A `ticked` goes out on the latest message's
 *   `post` (the worker's port, in the in-process sim its one `post`).
 * - **Failure** (§4.5): a throw out of a tick is an `error` reply on that channel (STORE_CORRUPT for `StoreCorrupt`,
 *   else INTERNAL, `jobId` null), which latches the handler as any `error` does; a latch stops the loop for good.
 * - **`stop()`** ends the loop's timer and the post's, for good (the in-process sim's `terminate`); an open step's
 *   staged writes are dropped with the engine (the store and the DiffStore both hold the last commit, so they agree).
 * - **The trailer** (§5.5, §8.1; D26, D27): the engine marks the columns whose tick set changed dirty in the DiffStore
 *   (its `markDirty`), and the flush and the backup's copy encode each column's pending and parked ticks and its drying
 *   timers (SP7e spec §7.4) with it (`TickSource`, the engine), a column holding ticks only included; the ticks past a
 *   column's 65,535 are dropped from its trailer and counted (`trailerDropped`), its timers dropped before any tick and
 *   not counted. The `dueOffset` of a pending tick and of a running timer counts from the last multiple of 30 at encoding
 *   (rulings R56's R-b), so a flush after ticks ran also re-encodes every column holding pending ticks and timers that
 *   run (`timedColumns`), changed or not (Task 27's review: two flushes a few ticks apart would else leave offsets
 *   stale); parked ticks and the timers outside the disc keep theirs.
 * - **At load** (§8.1; SP7f spec §9): each column's ticks, under any genKey, go to the engine's `loadTicks`, parked
 *   with their offsets until the first `view`'s disc sorts them (outside it they stay parked; inside it they resume
 *   when the column may tick, else their offsets run down in the heap as before the save) and moves the clock on over
 *   the ticks in which nothing is due (SP7e spec §9.2), then the loop is woken; a
 *   load before the attach (no engine yet) hands them to the engine the attach builds.
 * - **Old saves** (§8.2, D38): a `load` with `fluidSim` false (a world record without it, saved before SP7c) gives
 *   every decoded water entry without bit 7 bit 7 (lava untouched) before the rewrite and `setColumn`, and marks
 *   those columns dirty, so the next flush writes them with the page's `record` carrying `fluidSim: 1`; with `fluidSim`
 *   true the entries load as they are, so a permanent entry the sim wrote stays permanent across reloads. `lavaSim`
 *   does the same for lava (SP7e §12.3), beside it: a load may run either step, both or none.
 */
import { REVEAL_TICKS_WATER, SIM_POST_MS } from '../core/constants';
import { colKey, colKeyCx, colKeyCz } from '../core/coords';
import { parseHex64, type Hash64 } from '../core/hash';
import { checkParams } from '../core/params/kit';
import { SCHEMA } from '../core/params/schema';
import { seedFromInput } from '../core/seed';
import type { ColumnSample } from '../gen/column/columnStage';
import { createGenContext } from '../gen/context';
import { validateParamTrees } from '../gen/trees';
import { decodeColumnDiff, encodeColumnDiff, encodeColumnSections, type DecodedColumn, type FluidTick } from '../persist/diffCodec';
import { worldRange, type KV, type WriteOp, type WriteResult } from '../persist/kv';
import { createMemoryKV, type MemoryKV } from '../persist/memory';
import { copyOps, flushOps, historyOps, migrateColumn, remapDiff, remapOf, tableRelation, type HistoryWrite, type StateRecord, type WorldRecord } from '../persist/saves';
import { createDiffStore, type DiffStore } from '../sim/diffStore';
import { createDrainMaps } from '../sim/drainMap';
import { applyEdits, createEditScratch, generatedAt, readDiff, readVolume, type EditHooks, type EditScratch } from '../sim/edits';
import { createFluidSim, createSimLoop, voxelClass, type FluidSim, type SimClock, type SimLoop, type TickReport } from '../sim/fluidSim';
import { createPermanence, createSimSampler } from '../sim/permanence';
import { createStoreSimAccess, type CommitReport, type StoreSimAccess } from '../sim/simAccess';
import { underIce } from '../sim/underIce';
import { FLUID_LAVA, FLUID_WATER } from '../world/blocks/fluid';
import type { ColumnDiff } from '../world/store/api';
import { R_STORE_ID, SIM_THREAD } from '../world/store/reclaim';
import { attachStore, StoreCorrupt, type VoxelStore } from '../world/store/store';
import {
  parseToSim, unpackEdits, type BackedUpMsg, type BackupMsg, type ErrorCode, type FlushedMsg, type FlushMsg, type FromSim, type LoadMsg, type RecordMsg,
  type SimResumeMsg, type TickedMsg, type ToSim, type ViewMsg,
} from './protocol';

/** The messages that wait for an open step's commit (the module comment's "Steps"), and where their replies go. */
type StepWaiter = { readonly m: FlushMsg | BackupMsg | ViewMsg | RecordMsg; readonly post: (r: SimReply) => void };

/** The sim's limbo retry interval while entries are left (§2.1: it has no reply loop like the pool's). */
export const SIM_DRAIN_MS = 100;

export interface SimReply {
  readonly msg: FromSim;
  readonly transfer: ArrayBuffer[];
}

export interface SimHandler {
  /**
   * Handles `m`, after posting any pending `ticked` to `post` (SP7c D23); its reply goes to `post`, at once or, for
   * `load` and the messages after it, when the load settles. A later `ticked` goes to the latest message's `post`.
   */
  handle(m: unknown, post: (r: SimReply) => void): void;
  /** Frees this thread's limbo entries no live reader can hold (`store.drain()`); the entries left, 0 without a store. */
  drain(): number;
  /** Ends the tick loop's timer and the pending post's, for good: nothing ticks or posts unsolicited after it (SP7c). */
  stop(): void;
}

const err = (jobId: number | null, code: ErrorCode, message: string): SimReply => ({ msg: { type: 'error', jobId, epoch: null, code, message }, transfer: [] });
/** The message's integer id, or null (for the replies to malformed messages). */
const idOf = (raw: unknown): number | null => {
  const v = typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>)['id'] : undefined;
  return typeof v === 'number' && Number.isInteger(v) ? v : null;
};
const now = (): number => performance.now();

/** The real timers (`workers/` may read the global clock): the tick loop's default clock. */
const REAL_CLOCK: SimClock = {
  now,
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
};
/** The span of `ticked`'s tick p95 (SP7c §5.1: the last 2 s). */
const TICK_P95_WINDOW_MS = 2000;
/**
 * The busy ticks' ring: more than 2 s can hold (at most `SIM_CATCHUP_TICKS` = 2 ticks per 50 ms wake, so 80), so the
 * window is always whole. A post carries the busy ticks since the last one from it (`busyMs`, `busyHeld`, and each
 * one's age at the post, `busyAgoMs`), the newest 128 when more ran without a post (a post goes only with changes or at
 * the queue's end).
 */
const BUSY_RING = 128;

/** The sim's storage: `sim.worker.ts` opens IndexedDB (`openIdbKV`), tests a `MemoryKV`. */
export interface SimHandlerOptions {
  openKV(db: string): Promise<KV>;
  /** The tick loop's clock (SP7c §4.4); default the real timers. Tests pass a fake clock (`test/harness/fakeClock.ts`). */
  clock?: SimClock;
  /**
   * The held tick's classifier visits per tick (SP7c §2.3, Task 40a; `FluidSimOptions.searchBudget`); default
   * `SIM_SEARCH_VISITS`. The plumbing's tests that count ticks on a fake clock pass `Infinity`, so a first touch never
   * holds there (its results are the same either way).
   */
  searchBudget?: number;
  /**
   * The engine's per-tick update cap (`FluidSimOptions.maxUpdates`; default `SIM_MAX_UPDATES`): a test hook, as
   * `searchBudget`, so the step cases (rulings R59) spill a small flood over a step's ticks.
   */
  maxUpdates?: number;
}

/** The tick engine the handler builds at `attach` (SP7c §4.4). */
interface SimEngine {
  readonly access: StoreSimAccess;
  readonly sim: FluidSim;
  readonly loop: SimLoop;
  /** Drops every class cache (`Permanence.dropAll`): the first `simResume`'s generator context, or an Apply's pause. */
  readonly dropClasses: () => void;
  /** Every class "unknown" from an Apply's `simPause` (`Permanence.close`) … */
  closeClasses(): void;
  /** … to its `simResume` (`Permanence.open`). */
  openClasses(): void;
  /** The class of the generated source standing at (x, y, z), the classifier's (`applyEdits`' `standingClass`, SP7e §6.4). */
  readonly standingClass: (x: number, y: number, z: number) => number;
  /**
   * The class of voxel (x, y, z) as it stands (`applyEdits`' `currentClass`, §6.4): `voxelClass` over the store's
   * value and generated value with the classifier's `classOf`, the stepper's own rule.
   */
  readonly currentClass: (x: number, y: number, z: number) => number;
}

/** The open world's save state, kept from its `load` for the flush (Task 9) and the backup's copy (Task 25). */
interface OpenWorld {
  readonly kv: KV;
  readonly worldId: string;
  /** The last committed flush's. */
  flushSeq: number;
  /** The header genKey of the columns the sim writes (a later `record` replaces it). */
  genKey: Hash64;
  /** The stored state's `updated`, the original's last flush for a copy. */
  updated: number;
}

/** A `backup` and where its `backedUp` goes. */
interface PendingBackup {
  readonly m: BackupMsg;
  readonly post: (r: SimReply) => void;
}

/**
 * A `flush` waiting for the one in flight: the newest state, the history kept, every id it answers (ruling P4), and the
 * `backup` whose write it becomes, if one arrived.
 */
interface QueuedFlush {
  state: StateRecord;
  history: HistoryWrite | null;
  readonly waiters: Array<{ readonly id: number; readonly post: (r: SimReply) => void }>;
  backup: PendingBackup | null;
}

/** The ticks and timers the flush writes in each column's trailer (SP7c §8.1, SP7e spec §7.4): the engine (`FluidSim`). */
export interface TickSource {
  /** Column (cx, cz)'s pending and parked ticks, then its drying timers, at most 65,535 records. */
  ticksOf(cx: number, cz: number): readonly FluidTick[];
  /** Column (cx, cz)'s ticks past the trailer's 65,535, which `ticksOf` drops; timers not counted. */
  trailerOver(cx: number, cz: number): number;
  /** The colKeys of the columns holding ticks or timers. */
  columnsWithTicks(): Iterable<number>;
}

const NO_TICKS: readonly FluidTick[] = [];

/**
 * A flush's synchronous part (spec §3.2; the `persist.flush` bench row times it, §6.2): the dirty-column set taken
 * (`takeDirty`, which clears it), each column encoded under `genKey` with its ticks from `ticks` when it holds entries
 * or ticks (SP7c §5.5, §8.1: a column holding ticks only is written with 0 sections), else its key deleted, and the
 * batch with `state`, the history and the world record when given (`flushOps`). `taken` is the keys taken, which an
 * aborted write marks dirty again; `bytes` the encoded columns' total. With no `ticks` (the bench's call) no trailer
 * carries any.
 */
export function flushSyncPart(
  diffs: DiffStore, worldId: string, genKey: Hash64, state: StateRecord, history: HistoryWrite | null, world: WorldRecord | null,
  ticks: TickSource | null = null,
): { ops: WriteOp[]; taken: Float64Array; bytes: number } {
  const taken = diffs.takeDirty();
  const cols: Array<{ key: number; bytes: Uint8Array | null }> = [];
  let bytes = 0;
  for (const key of taken) {
    const b = encodeColumn(diffs, ticks, key, genKey);
    if (b !== null) bytes += b.byteLength;
    cols.push({ key, bytes: b });
  }
  return { ops: flushOps(worldId, cols, state, history, world), taken, bytes };
}

/** Column `key` encoded under `genKey` with its entries and ticks, or null when it holds neither. */
function encodeColumn(diffs: DiffStore, ticks: TickSource | null, key: number, genKey: Hash64): Uint8Array | null {
  const cx = colKeyCx(key);
  const cz = colKeyCz(key);
  const col = diffs.columnSections(cx, cz);
  const t = ticks === null ? NO_TICKS : ticks.ticksOf(cx, cz);
  return col === null && t.length === 0 ? null : encodeColumnSections(col, genKey, t);
}

/**
 * The backup's copy (spec §3.6, D19): `newWorld`, the state under `newId` with `flushSeq` (the original's in the same
 * write) and `updated` (the original's last committed), the history under `newId` (its index and every step's record,
 * SP5c spec §5), and every column of the DiffStore or of `ticks` (their sorted union, SP7c §5.5) encoded under
 * `genKey` with its ticks.
 */
function backupCopyOps(diffs: DiffStore, m: BackupMsg, genKey: Hash64, flushSeq: number, updated: number, ticks: TickSource | null): WriteOp[] {
  const keys = new Set(diffs.columns());
  if (ticks !== null) for (const key of ticks.columnsWithTicks()) keys.add(key);
  const cols: Array<{ key: number; bytes: Uint8Array }> = [];
  for (const key of Float64Array.from(keys).sort()) {
    const b = encodeColumn(diffs, ticks, key, genKey);
    if (b !== null) cols.push({ key, bytes: b });
  }
  const state: StateRecord = { ...m.state, worldId: m.newId, flushSeq, updated };
  return copyOps(m.newWorld, state, m.history, cols);
}

/** A record decoded and remapped, waiting for the rewrite's write before it reaches the DiffStore and the engine. */
interface LoadedColumn {
  readonly key: number;
  readonly diff: ColumnDiff;
  readonly genKey: Hash64;
  /** Its trailer's ticks, whatever its genKey (SP7f spec §9). */
  readonly ticks: readonly FluidTick[];
}

/** The saved ticks of one column, as a load hands them to the engine. */
interface ColumnTicks {
  readonly cx: number;
  readonly cz: number;
  readonly ticks: readonly FluidTick[];
}

/**
 * Runs a `load` (see the module comment): resolves its `loaded` reply once the read and the rewrite's write settled,
 * the DiffStore holds the world's entries and `loadTicks` received the columns' ticks, in one call; rejects (an INTERNAL
 * `error`) on a KV failure, with the DiffStore untouched and no tick loaded.
 */
async function runLoad(
  m: LoadMsg, o: SimHandlerOptions, diffs: DiffStore, loadTicks: (cols: readonly ColumnTicks[]) => void,
): Promise<{ reply: SimReply; world: OpenWorld }> {
  const kv = await o.openKV(m.db);
  const [all] = await kv.read([{ op: 'getAll', store: 'diffs', range: worldRange(m.worldId) }]);
  const { keys, values } = all as { keys: ReadonlyArray<readonly [string, number]>; values: readonly unknown[] };
  const t0 = now();
  const genKey = parseHex64(m.genKey);
  const relation = tableRelation(m.stateTable);
  const to = relation === 'other' ? remapOf(m.stateTable).to : null;
  const cols: LoadedColumn[] = [];
  const skipped: number[] = [];
  /** The columns whose entries the old save's migration changed, written by the next flush. */
  const migrated: number[] = [];
  let unknownStates = 0;
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i]![1];
    const bytes = values[i];
    let decoded: DecodedColumn;
    try {
      if (!(bytes instanceof Uint8Array)) throw new TypeError('not bytes');
      decoded = decodeColumnDiff(bytes, m.stateTable.length);
    } catch {
      skipped.push(key);
      continue;
    }
    // Kept under any genKey: a tick only asks for a voxel to be looked at, so an old one writes nothing wrong (SP7f §9).
    const ticks = decoded.ticks;
    let diff = decoded.diff;
    if (to !== null) {
      const r = remapDiff(diff, to);
      diff = r.diff;
      unknownStates += r.unknown;
    }
    // A save from before SP7c (D38), or before SP7e for lava (its §12.3): the entries of that fluid without bit 7 gain
    // it, before a rewrite re-encodes the column.
    const water = !m.fluidSim && migrateColumn(diff, FLUID_WATER);
    const lava = !m.lavaSim && migrateColumn(diff, FLUID_LAVA);
    if (water || lava) migrated.push(key);
    cols.push({ key, diff, genKey: decoded.genKey, ticks });
  }
  let decodeMs = now() - t0;
  if (m.rewrite !== null) {
    const ops: WriteOp[] = [{ op: 'put', store: 'worlds', key: m.rewrite.world.id, value: m.rewrite.world }];
    if (relation === 'other') {
      for (const c of cols) ops.push({ op: 'put', store: 'diffs', key: [m.worldId, c.key], value: encodeColumnDiff(c.diff, c.genKey, c.ticks) });
      if (m.rewrite.history !== null) ops.push(...historyOps(m.worldId, m.rewrite.history));
      // Still under the old table's ids, they would decode against the wrong table at the next open (D22).
      for (const key of skipped) ops.push({ op: 'delete', store: 'diffs', key: [m.worldId, key] });
    }
    const w = await kv.write(ops);
    if (w.status !== 'complete') throw new Error(`the world record's rewrite did not commit: ${w.status} (${w.errorName ?? 'no error name'})`);
  }
  const t1 = now();
  let entries = 0;
  for (const c of cols) {
    // A tick-only column adds nothing to the entry set; its ticks still load.
    if (c.diff.sy.length > 0) diffs.setColumn(colKeyCx(c.key), colKeyCz(c.key), c.diff);
    entries += c.diff.value.length;
  }
  diffs.markDirty(migrated);
  const ticking = cols.filter((c) => c.ticks.length > 0);
  if (ticking.length > 0) loadTicks(ticking.map((c) => ({ cx: colKeyCx(c.key), cz: colKeyCz(c.key), ticks: c.ticks })));
  decodeMs += now() - t1;
  const entryCols = Float64Array.from(diffs.columns());
  const msg: FromSim = { type: 'loaded', id: m.id, entryCols, entries, unknownStates, skippedColumns: skipped.length, decodeMs };
  return {
    reply: { msg, transfer: [entryCols.buffer] },
    world: { kv, worldId: m.worldId, flushSeq: m.flushSeq, genKey, updated: m.updated },
  };
}

export function createSimHandler(o: SimHandlerOptions): SimHandler {
  let store: VoxelStore | null = null;
  const diffs = createDiffStore();
  /** The relight rings and the 3 × 3 cache (≈ 9 MB), shared by the batches and the ticks' commits; allocated at `attach`. */
  let scratch: EditScratch | null = null;
  /** The first `error` reply's code and message, once one was sent: later batches write nothing. */
  let failed: string | null = null;
  /** A `load` arrived (a second one is BAD_MESSAGE). */
  let loadSeen = false;
  /** A `load` is in flight: every message arriving meanwhile waits in `waiting`, in arrival order. */
  let loading = false;
  const waiting: Array<{ readonly raw: unknown; readonly post: (r: SimReply) => void }> = [];
  /** The open world, once its `load` settled (read by the flush, Task 9, and the backup, Task 25). */
  let world: OpenWorld | null = null;
  /** A flush's write is out; a later `flush` waits in `queued`. */
  let flushing = false;
  let queued: QueuedFlush | null = null;
  /** What the next flush writes besides its own: an aborted flush's history, and the latest `record` not yet committed. */
  let pendingHistory: HistoryWrite | null = null;
  let pendingRecord: WorldRecord | null = null;
  const clock = o.clock ?? REAL_CLOCK;
  /** The tick engine, built at `attach` (SP7c §4.4). */
  let engine: SimEngine | null = null;
  /** The column sampler of the generator context the last accepted `simResume` built (D29); null before one. */
  let sampler: ((cx: number, cz: number) => ColumnSample) | null = null;
  /** A `simResume` was accepted and no `simPause` came after it: the loop may run. */
  let resumed = false;
  /** `stop()` was called. */
  let stopped = false;
  /** The latest message's `post`: where a `ticked` goes (D23). */
  let channel: ((r: SimReply) => void) | null = null;
  /** The pending `ticked`: its dirty colKeys, and each touched column's `diffs.has` before its first change since the last post. */
  const postDirty = new Set<number>();
  const hadEntries = new Map<number, boolean>();
  /** The ticks run since the last post, the last post's clock time, and the post's timer (armed while `postArmed`). */
  let postTicks = 0;
  let lastPostAt = Number.NEGATIVE_INFINITY;
  let postTimer: unknown = null;
  let postArmed = false;
  /** A message went out with the queue's count above 0 and no `ticked` with 0 since: the queue's end is owed (SP7e spec §14). */
  let owesQuiet = false;
  /**
   * The most updates of a tick, and the most deferrals of a run tick, since the last post (rulings R59 (f): a post
   * follows a step's commit, whose own tick may defer nothing while the step's first deferred most, so the post shows
   * the step's peak, never a 0 that reads as rest); with no such tick since the last post they keep the last post's (a
   * held tick, which defers nothing, keeps them). A quiet tick (nothing evaluated or deferred, no step open) or a tick
   * that leaves nothing due also ends the window, the values kept (rulings R62): the next run tick replaces them, so a
   * post never shows a peak from before a quiet spell (L12's no-op backlog in L15's first post).
   */
  let lastUpdates = 0;
  let lastDeferred = 0;
  let updatesSincePost = false;
  let ranSincePost = false;
  /**
   * The busy ticks' (updates > 0, or held) clock times, durations and held flags, a ring of `BUSY_RING` (`busyN` written
   * so far, `busyPosted` of them when the last post went). A post carries each one's age then (`busyAgoMs`), so a
   * reader keeps the ticks of its own window by time (rulings R62: the first post carries busy ticks from before it).
   */
  const busyAt = new Float64Array(BUSY_RING);
  const busyMs = new Float64Array(BUSY_RING);
  const busyHeld = new Uint8Array(BUSY_RING);
  let busyN = 0;
  let busyPosted = 0;
  /** The ticks the flushes dropped past a column's 65,535 (§8.1), cumulative. */
  let trailerDropped = 0;
  /** A load's ticks with no engine yet (a load before the attach), handed to the engine the attach builds. */
  const unloaded: ColumnTicks[] = [];
  /** The engine's `simTick` at the last flush's encoding (§8.1: a pending tick's `dueOffset` moves with it). */
  let flushedAtTick = 0;
  /** The messages waiting for the open step's commit, in arrival order (the module comment's "Steps"). */
  const stepWaiting: StepWaiter[] = [];
  /** The loop ticks run since the first of them arrived (at `REVEAL_TICKS_WATER` the step is committed). */
  let stepWaitTicks = 0;

  /** The busy ticks' p95 over the last `TICK_P95_WINDOW_MS` (nearest rank), 0 with none. */
  const tickP95 = (): number => {
    const from = clock.now() - TICK_P95_WINDOW_MS;
    const n = busyN < BUSY_RING ? busyN : BUSY_RING;
    const ms: number[] = [];
    for (let k = 0; k < n; k++) if (busyAt[k]! > from) ms.push(busyMs[k]!);
    if (ms.length === 0) return 0;
    ms.sort((a, b) => a - b);
    return ms[Math.ceil(0.95 * ms.length) - 1]!;
  };
  /** Posts the pending `ticked` to `post` (its timer disarmed), then starts the next window. */
  const postTicked = (post: (r: SimReply) => void): void => {
    if (postArmed) {
      clock.clear(postTimer);
      postArmed = false;
      postTimer = null;
    }
    const added: number[] = [];
    const removed: number[] = [];
    for (const [col, before] of hadEntries) {
      const after = diffs.has(colKeyCx(col), colKeyCz(col));
      if (after && !before) added.push(col);
      else if (before && !after) removed.push(col);
    }
    const dirty = Float64Array.from(postDirty).sort();
    const entryAdded = Float64Array.from(added).sort();
    const entryRemoved = Float64Array.from(removed).sort();
    // The busy ticks since the last post, oldest first (the newest `BUSY_RING` when more ran).
    const from = Math.max(busyPosted, busyN - BUSY_RING);
    const sinceMs = new Float64Array(busyN - from);
    const sinceHeld = new Uint8Array(busyN - from);
    const sinceAgo = new Float64Array(busyN - from);
    const t = clock.now();
    for (let i = from; i < busyN; i++) {
      sinceMs[i - from] = busyMs[i % BUSY_RING]!;
      sinceHeld[i - from] = busyHeld[i % BUSY_RING]!;
      sinceAgo[i - from] = t - busyAt[i % BUSY_RING]!;
    }
    busyPosted = busyN;
    const pending = engine!.sim.pendingCount();
    owesQuiet = pending > 0;
    const msg: TickedMsg = {
      type: 'ticked', dirty, entryAdded, entryRemoved, ticks: postTicks, tickP95Ms: tickP95(), updates: lastUpdates, deferred: lastDeferred,
      parked: engine!.sim.parkedCount(), tps: engine!.loop.effectiveTps, pending, busyMs: sinceMs, busyHeld: sinceHeld, busyAgoMs: sinceAgo,
    };
    postDirty.clear();
    hadEntries.clear();
    postTicks = 0;
    updatesSincePost = false;
    ranSincePost = false;
    lastPostAt = clock.now();
    post({ msg, transfer: [dirty.buffer, entryAdded.buffer, entryRemoved.buffer, sinceMs.buffer, sinceHeld.buffer, sinceAgo.buffer] });
  };
  /** Something to post: changes, or the end of a queue the page was told of. */
  const postDue = (): boolean => hadEntries.size > 0 || (owesQuiet && engine!.sim.pendingCount() === 0);
  /** The post's timer. */
  const firePost = (): void => {
    postArmed = false;
    postTimer = null;
    if (!stopped && channel !== null && postDue()) postTicked(channel);
  };
  /** Folds a tick's commit into the pending post. */
  const fold = (c: CommitReport): void => {
    // A touched column's entries before the commit: absent when the commit added them, present when it removed them.
    for (const col of c.entryAdded) if (!hadEntries.has(col)) hadEntries.set(col, false);
    for (const col of c.entryRemoved) if (!hadEntries.has(col)) hadEntries.set(col, true);
    for (const col of c.dirty) {
      postDirty.add(col);
      if (!hadEntries.has(col)) hadEntries.set(col, diffs.has(colKeyCx(col), colKeyCz(col)));
    }
  };
  /** The loop's `onTick`: the tick's figures and commit into the pending post, posted at once or by the post's timer. */
  const onTick = (r: TickReport, ms: number): void => {
    postTicks++;
    // A held tick pops nothing (`deferred` 0) while every due entry still waits: "+n deferred" keeps the last run's.
    if (!r.held && r.updates === 0 && r.deferred === 0 && !engine!.sim.stepOpen) {
      // A quiet tick (nothing evaluated or deferred, no step open) ends the window (rulings R62): the next run tick
      // replaces the values shown, so a post never shows a peak from before a quiet spell.
      ranSincePost = false;
      updatesSincePost = false;
    } else if (!r.held) {
      lastDeferred = ranSincePost && lastDeferred > r.deferred ? lastDeferred : r.deferred;
      ranSincePost = true;
    }
    if (r.updates > 0) {
      lastUpdates = updatesSincePost && lastUpdates > r.updates ? lastUpdates : r.updates;
      updatesSincePost = true;
    }
    // The loop sleeps after a tick that leaves nothing due, until an edit or a timer of drying wakes it: that tick ends
    // the window too (its values kept for the post), so a quiet spell ends it whichever tick of the 5-tick grid the
    // next work is due at.
    if (engine!.sim.nextDue() === -1) {
      ranSincePost = false;
      updatesSincePost = false;
    }
    // A held tick popped nothing, but its search's time counts in the tick p95 (§2.3).
    if (r.updates > 0 || r.held) {
      const k = busyN++ % BUSY_RING;
      busyAt[k] = clock.now();
      busyMs[k] = ms;
      busyHeld[k] = r.held ? 1 : 0;
    }
    fold(engine!.access.takeCommitted());
    pendPost();
    // The step closed (or has kept its waiters a step's ticks): the messages waiting for it run now.
    if (stepWaiting.length > 0) {
      if (!engine!.sim.stepOpen) runWaiting();
      else if (++stepWaitTicks >= REVEAL_TICKS_WATER) settleStep();
    }
  };
  /** Posts what is due (`postDue`) when `SIM_POST_MS` passed since the last post, else arms the post's timer. */
  const pendPost = (): void => {
    if (channel === null || !postDue()) return;
    const since = clock.now() - lastPostAt;
    if (since >= SIM_POST_MS) postTicked(channel);
    else if (!postArmed) {
      postArmed = true;
      postTimer = clock.set(firePost, SIM_POST_MS - since);
    }
  };
  /**
   * Closes the engine's open step (the module comment's "Steps"): its commit folded into the pending post, which goes
   * with the next reply or by the post's rule. Nothing without an engine or an open step; a throw out of the commit is
   * the caller's (it latches).
   */
  const closeOpenStep = (): void => {
    if (engine === null || !engine.sim.stepOpen) return;
    engine.sim.closeStep();
    fold(engine.access.takeCommitted());
    pendPost();
  };
  /**
   * Runs the messages waiting for the step's commit, in arrival order (the step closed, or the handler latched: each
   * then answers as after a latch). One at a time off the queue, so a throw out of one leaves the rest for the latch's
   * own run.
   */
  const runWaiting = (): void => {
    stepWaitTicks = 0;
    while (stepWaiting.length > 0) {
      const w = stepWaiting.shift()!;
      const m = w.m;
      if (m.type === 'flush') onFlush(m, w.post);
      else if (m.type === 'backup') onBackup(m, w.post);
      else if (m.type === 'view') onView(m, w.post);
      else onRecord(m, w.post);
    }
  };
  /** Commits an open step now (a throw latches), then runs the messages waiting for it. */
  const settleStep = (): void => {
    if (failed === null) {
      try {
        closeOpenStep();
      } catch (e) {
        onError(e);
      }
    }
    runWaiting();
  };
  /**
   * `m` waits for the open step's commit (the module comment's "Steps"): an autosave flush (`atStepEnd`), a backup or a
   * `view` while a step is open and the loop runs, or any of them, or a `record`, behind a message already waiting.
   */
  const waitsForStep = (m: ToSim): boolean => {
    const kind = m.type === 'view' || m.type === 'backup' || (m.type === 'flush' && m.atStepEnd === true) ? 1 : m.type === 'record' ? 2 : 0;
    if (kind === 0) return false;
    if (stepWaiting.length > 0) return true;
    return kind === 1 && engine !== null && engine.sim.stepOpen && resumed && failed === null && !stopped;
  };
  /** Wakes the loop (`SimLoop.wake`) when it may run (resumed, not latched, not stopped). */
  const wake = (): void => {
    if (engine !== null && resumed && failed === null && !stopped) engine.loop.wake();
  };
  /** Posts `r`, after any pending `ticked` (D23), latching the handler (and stopping the loop) on its first `error` reply. */
  const send = (r: SimReply, post: (r: SimReply) => void): void => {
    if (hadEntries.size > 0 && !stopped) postTicked(post);
    let latch = false;
    if (r.msg.type === 'error' && failed === null) {
      failed = `${r.msg.code}: ${r.msg.message}`;
      engine?.loop.stop();
      latch = true;
    }
    post(r);
    // No tick closes the step after a latch: the messages waiting for it are answered now.
    if (latch && stepWaiting.length > 0) runWaiting();
  };
  /** A throw out of a tick (§4.5): an `error` reply on the channel, which latches. */
  const onError = (e: unknown): void => {
    send(err(null, e instanceof StoreCorrupt ? 'STORE_CORRUPT' : 'INTERNAL', e instanceof Error ? e.message : String(e)), channel ?? (() => {}));
  };
  /**
   * The loop's `onTick`: a throw out of it (the commit's take, the post) goes to `onError` and latches, as a tick's
   * does (§4.5).
   */
  const onTickOrError = (r: TickReport, ms: number): void => {
    try {
      onTick(r, ms);
    } catch (e) {
      onError(e);
    }
  };
  /** The tick engine over the attached store `s` (the module comment's "At `attach`"). */
  const buildEngine = (s: VoxelStore): SimEngine => {
    // Below Decorated the store's `generated` is the proto's fluid: the classifier and the wake read such a column as
    // missing (SP7f spec §7.2, Task 23a).
    const decorated = (cx: number, cz: number): boolean => s.hasFinal(cx, cz);
    const perm = createPermanence({
      proto: (cx, cz) => s.proto(cx, cz),
      hasProto: (cx, cz) => s.hasProto(cx, cz),
      generated: (cx, cz) => s.generated(cx, cz),
      decorated,
      sample: (cx, cz) => (sampler === null ? null : sampler(cx, cz)),
    });
    const access = createStoreSimAccess(s, diffs, scratch ??= createEditScratch(), perm.classOf, now);
    // The held tick's pre-pass reads the protos outside the evaluation's read section: its own (§2.3, Task 40a).
    const classes = {
      prepare: (cx: number, cz: number, budget: number): number => {
        s.enterRead();
        try {
          return perm.prepare(cx, cz, budget);
        } finally {
          s.exitRead();
        }
      },
      ready: perm.ready,
    };
    const sim = createFluidSim({
      world: access, classOf: perm.classOf, lacked: () => perm.lacked, drain: createDrainMaps(), classReady: perm.tickReady, decorated,
      openWater: perm.openWater, onColumnGone: perm.drop, notes: perm, markDirty: (keys) => diffs.markDirty(keys), classes,
      ...(o.searchBudget === undefined ? {} : { searchBudget: o.searchBudget }),
      ...(o.maxUpdates === undefined ? {} : { maxUpdates: o.maxUpdates }),
    });
    const loop = createSimLoop({ sim, clock, reserve: () => access.reserve(), onTick: onTickOrError, onError });
    const currentClass = (x: number, y: number, z: number): number => {
      const g = s.generated(x >> 4, z >> 4);
      const p = s.proto(x >> 4, z >> 4);
      const generated = g === null || p === null ? -1 : underIce(generatedAt(g, x, y, z), p.fluid(x & 15, y, z & 15));
      return voxelClass((s.blockAt(x, y, z) << 8) | s.fluidAt(x, y, z), generated, perm.classOf, x, y, z);
    };
    return {
      access, sim, loop, dropClasses: () => perm.dropAll(), closeClasses: () => perm.close(), openClasses: () => perm.open(),
      standingClass: perm.classOf,
      currentClass,
    };
  };
  /**
   * The edit batch's hooks (the module comment's "Scheduling"): `written` is the engine's `editedBatch`, the columns of
   * what it schedules collected into `cols`, which the caller marks dirty before it wakes the loop; `standingClass`
   * the classifier's answer; `currentClass` the engine's once a `simResume` built a generator context (before it every class
   * would read `CLASS_MISSING`, so it is absent and a take removes, as before SP7c; the page posts `simResume` before any
   * edit). Over an Apply's pause it stays present, its classes unknown (SP7e spec §12.4): taken away, `validate` would
   * read "no hook: a take removes any fluid", and the empty bucket would drain the sea.
   */
  const editHooks = (e: SimEngine, cols: Set<number>): EditHooks => ({
    written: (b) => { e.sim.editedBatch(b, cols); },
    standingClass: e.standingClass,
    ...(sampler === null ? {} : { currentClass: e.currentClass }),
  });

  /**
   * A `simResume` arriving (no reply): the params checked as a pool's `configure` (BAD_PARAMS, latching), the generator
   * context built and its sampler set; the first also drops the class caches (one after a `simPause` finds the old
   * terrain's ticks and classes dropped already, and keeps the ticks of the edits made since: SP7e spec §12.4); the
   * classes opened; then the loop is woken.
   */
  const onSimResume = (m: SimResumeMsg, post: (r: SimReply) => void): void => {
    if (failed !== null) return;
    const r = checkParams(SCHEMA, m.params);
    const issues = r.ok ? validateParamTrees(r.value) : r.issues;
    if (!r.ok || issues.length > 0) return send(err(null, 'BAD_PARAMS', issues.slice(0, 5).map((i) => `${i.path}: ${i.code}`).join('; ')), post);
    const first = sampler === null;
    sampler = createSimSampler(createGenContext(seedFromInput(m.seedText), r.value));
    if (engine !== null) {
      if (first) engine.dropClasses();
      engine.openClasses();
    }
    resumed = true;
    wake();
  };
  /**
   * A `view` arriving (or run when the step it waited for closed): the engine's disc set (the re-park), the loop woken,
   * answered `viewed` after any pending `ticked`. After a latch the disc stays (`setDisc` would commit a step a throw
   * left half evaluated): `viewed` only.
   */
  const onView = (m: ViewMsg, post: (r: SimReply) => void): void => {
    if (engine === null) return send(err(null, 'NOT_ATTACHED', 'no attach yet'), post);
    if (failed === null) {
      try {
        closeOpenStep();
        wake();
        engine.sim.setDisc(m.cx, m.cz, m.simDistance);
      } catch (e) {
        return onError(e);
      }
      wake();
    }
    send({ msg: { type: 'viewed', seq: m.seq }, transfer: [] }, post);
  };

  /**
   * Runs a flush's synchronous part, with `backup`'s copy after it when given, and issues its write; when it settles,
   * answers `waiters` with its outcome, then the backup, and runs the flush queued meanwhile.
   */
  const runFlush = (w: OpenWorld, state: StateRecord, history: HistoryWrite | null, waiters: QueuedFlush['waiters'], backup: PendingBackup | null): void => {
    const answer = (msg: FlushedMsg | null, e: string | null): void => {
      for (const x of waiters) send(msg !== null ? { msg: { ...msg, id: x.id }, transfer: [] } : err(x.id, 'INTERNAL', e!), x.post);
      if (backup === null) return;
      if (msg === null) return send(err(backup.m.id, 'INTERNAL', e!), backup.post);
      const error = msg.ok ? null : msg.status === 'closed' ? 'closed' : (msg.errorName ?? 'AbortError');
      const done: BackedUpMsg = { type: 'backedUp', id: backup.m.id, ok: msg.ok, error };
      send({ msg: done, transfer: [] }, backup.post);
    };
    let keys: Float64Array;
    let write: Promise<WriteResult>;
    let syncMs: number;
    let columns: number;
    let bytes: number;
    let hist: HistoryWrite | null;
    let record: WorldRecord | null;
    const flushSeq = w.flushSeq + 1;
    const t0 = now();
    try {
      hist = history ?? pendingHistory;
      record = pendingRecord;
      // Every save lies between whole steps (rulings R59): an open step's writes reach the store and the DiffStore first.
      closeOpenStep();
      wake();
      const ticks = engine === null ? null : engine.sim;
      // The `dueOffset` of a pending tick and of a running timer counts from the last multiple of 30 at encoding, which
      // moves with the ticks: a column whose ticks and timers are unchanged since the last flush is encoded again when
      // ticks ran since (Task 27's review), so a reload never runs them late, nor starts a film's wait again from the last save. Parked
      // ticks and the timers outside the disc keep theirs, and a column whose tick set changed is dirty already.
      if (ticks !== null && ticks.simTick !== flushedAtTick) {
        diffs.markDirty(ticks.timedColumns());
        flushedAtTick = ticks.simTick;
      }
      const part = flushSyncPart(diffs, w.worldId, w.genKey, { ...state, flushSeq }, hist, record, ticks);
      keys = part.taken;
      columns = keys.length;
      bytes = part.bytes;
      if (ticks !== null) for (const key of keys) trailerDropped += ticks.trailerOver(colKeyCx(key), colKeyCz(key));
      const ops = backup === null ? part.ops : part.ops.concat(backupCopyOps(diffs, backup.m, w.genKey, flushSeq, w.updated, ticks));
      pendingHistory = null;
      pendingRecord = null;
      syncMs = now() - t0;
      write = w.kv.write(ops);
    } catch (e) {
      answer(null, e instanceof Error ? e.message : String(e));
      return;
    }
    flushing = true;
    const t1 = now();
    write.then((r): FlushedMsg => {
      const commitMs = now() - t1;
      if (r.status === 'complete') {
        w.flushSeq = flushSeq;
        w.updated = state.updated;
        return { type: 'flushed', id: 0, ok: true, flushSeq, columns, bytes, syncMs, commitMs };
      }
      // Not written: the columns, the history and the record go to the next flush (newer ones win).
      diffs.markDirty(keys);
      if (queued === null || queued.history === null) pendingHistory = hist;
      pendingRecord ??= record;
      return { type: 'flushed', id: 0, ok: false, status: r.status, errorName: r.errorName };
    }).then(
      (msg) => answer(msg, null),
      (e: unknown) => answer(null, e instanceof Error ? e.message : String(e)),
    ).then(() => {
      flushing = false;
      const q = queued;
      queued = null;
      if (q === null) return;
      if (failed !== null) {
        const why = `the sim failed earlier (${failed}): nothing written`;
        for (const x of q.waiters) send(err(x.id, 'INTERNAL', why), x.post);
        if (q.backup !== null) send(err(q.backup.m.id, 'INTERNAL', why), q.backup.post);
        return;
      }
      runFlush(w, q.state, q.history, q.waiters, q.backup);
    });
  };

  /** A `flush` arriving: run at once, or queued behind the one in flight (replacing a queued one's state). */
  const onFlush = (m: FlushMsg, post: (r: SimReply) => void): void => {
    if (failed !== null) return send(err(m.id, 'INTERNAL', `the sim failed earlier (${failed}): nothing written`), post);
    if (world === null) return send(err(m.id, 'BAD_MESSAGE', 'no world is loaded'), post);
    if (m.state.worldId !== world.worldId || (m.history !== null && m.history.worldId !== world.worldId)) {
      return send(err(m.id, 'BAD_MESSAGE', `a flush of another world than ${world.worldId}`), post);
    }
    const history = m.history;
    if (!flushing) return runFlush(world, m.state, history, [{ id: m.id, post }], null);
    if (queued === null) queued = { state: m.state, history, waiters: [{ id: m.id, post }], backup: null };
    else {
      queued.state = m.state;
      if (history !== null) queued.history = history;
      queued.waiters.push({ id: m.id, post });
    }
  };

  /**
   * A `backup` arriving: run at once as a flush with the copy, or queued behind the one in flight, its state and history
   * replacing a queued flush's (which it absorbs). One backup at a time: the page waits for `backedUp`.
   */
  const onBackup = (m: BackupMsg, post: (r: SimReply) => void): void => {
    if (failed !== null) return send(err(m.id, 'INTERNAL', `the sim failed earlier (${failed}): nothing written`), post);
    if (world === null) return send(err(m.id, 'BAD_MESSAGE', 'no world is loaded'), post);
    if (m.state.worldId !== world.worldId || m.history.worldId !== world.worldId || m.newWorld.backupOf !== world.worldId || m.newId === world.worldId) {
      return send(err(m.id, 'BAD_MESSAGE', `a backup of another world than ${world.worldId}, or into it`), post);
    }
    if (queued !== null && queued.backup !== null) return send(err(m.id, 'BAD_MESSAGE', 'a backup is already waiting'), post);
    const backup: PendingBackup = { m, post };
    if (!flushing) return runFlush(world, m.state, m.history, [], backup);
    if (queued === null) queued = { state: m.state, history: m.history, waiters: [], backup };
    else {
      queued.state = m.state;
      queued.history = m.history;
      queued.backup = backup;
    }
  };

  /** A `record` arriving: pending for the next flush, its genKey the header of every column encoded from now on. */
  const onRecord = (m: RecordMsg, post: (r: SimReply) => void): void => {
    if (failed !== null) return;
    if (world === null) return send(err(null, 'BAD_MESSAGE', 'no world is loaded'), post);
    if (m.world.id !== world.worldId) return send(err(null, 'BAD_MESSAGE', `a record of another world than ${world.worldId}`), post);
    world.genKey = parseHex64(m.world.genKey);
    pendingRecord = m.world;
  };

  const run = (raw: unknown, post: (r: SimReply) => void): void => {
    const m = parseToSim(raw);
    if (m !== null && waitsForStep(m)) {
      stepWaiting.push({ m: m as StepWaiter['m'], post });
      return;
    }
    // A message that cannot wait commits the open step first and runs the messages waiting for it (the module
    // comment's "Steps"), so they keep their order with it; it then closes no step of its own.
    if (m !== null && stepWaiting.length > 0 && (m.type === 'edits' || m.type === 'flush' || m.type === 'simPause' || m.type === 'load')) settleStep();
    if (m !== null && m.type === 'flush') return onFlush(m, post);
    if (m !== null && m.type === 'record') return onRecord(m, post);
    if (m !== null && m.type === 'backup') return onBackup(m, post);
    if (m !== null && m.type === 'simResume') return onSimResume(m, post);
    if (m !== null && m.type === 'view') return onView(m, post);
    if (m !== null && m.type === 'simPause') {
      resumed = false;
      engine?.loop.stop();
      // The Apply's refill never meets staged writes (§8.3): an open step is committed now.
      if (failed === null) {
        try {
          closeOpenStep();
          // The Apply regenerates the terrain under every tick and class (D40): they go now, so that what an edit
          // schedules on the new terrain before the resume stays (SP7e spec §12.4). Before the first `simResume` there
          // are no old classes, and the loaded ticks live until it.
          if (sampler !== null && engine !== null) {
            const cols = engine.sim.dropAllTicks();
            if (cols.length > 0) diffs.markDirty(cols);
            engine.dropClasses();
            engine.closeClasses();
          }
        } catch (e) {
          onError(e);
        }
      }
      return;
    }
    if (m === null || m.type !== 'load') {
      send(reply(raw, m), post);
      return;
    }
    if (loadSeen) {
      send(err(m.id, 'BAD_MESSAGE', 'the world is already loaded'), post);
      return;
    }
    loadSeen = true;
    loading = true;
    const loadTicks = (cols: readonly ColumnTicks[]): void => {
      // Loaded timers count from `simTick`, which stands still in the sleep that a film of an earlier edit leaves.
      wake();
      for (const c of cols) {
        if (engine !== null) engine.sim.loadTicks(c.cx, c.cz, c.ticks);
        else unloaded.push(c);
      }
    };
    runLoad(m, o, diffs, loadTicks).then(
      (r) => {
        world = r.world;
        return r.reply;
      },
      (e: unknown) => err(m.id, 'INTERNAL', e instanceof Error ? e.message : String(e)),
    ).then((r) => {
      loading = false;
      // Loaded ticks inside the disc resume once their columns may tick (§7).
      wake();
      send(r, post);
      while (!loading && waiting.length > 0) {
        const next = waiting.shift()!;
        run(next.raw, next.post);
      }
    });
  };
  /** The reply to `raw`, `m` its guard's reading. */
  const reply = (raw: unknown, m: ToSim | null): SimReply => {
    const id = idOf(raw);
    if (m === null) return err(id, 'BAD_MESSAGE', 'malformed message');
    try {
      switch (m.type) {
        case 'attach': {
          if (store !== null) {
            // A posted SharedArrayBuffer arrives as a new object, so the store id decides (SP4b spec §2.8).
            const same = Atomics.load(new Int32Array(m.handles.reclaim), R_STORE_ID) === store.storeId;
            return same ? { msg: { type: 'attached' }, transfer: [] } : err(null, 'BAD_MESSAGE', 'the store is already attached');
          }
          store = attachStore(m.handles, SIM_THREAD);
          engine = buildEngine(store);
          for (const u of unloaded.splice(0)) engine.sim.loadTicks(u.cx, u.cz, u.ticks);
          return { msg: { type: 'attached' }, transfer: [] };
        }
        case 'edits': {
          if (failed !== null) return err(m.id, 'INTERNAL', `the sim failed earlier (${failed}): nothing written`);
          if (store === null) return err(m.id, 'NOT_ATTACHED', 'no attach yet');
          const batch = 'packed' in m ? unpackEdits(m.packed) : m.edits;
          // No later commit overwrites an edit (rulings R59): an open step's writes reach the store first.
          closeOpenStep();
          // The batch schedules from `simTick`, which stands still while the loop sleeps.
          wake();
          const cols = new Set<number>();
          const r = applyEdits(store, diffs, scratch ??= createEditScratch(), batch, now, engine === null ? undefined : editHooks(engine, cols));
          if (r.refused === null && engine !== null) {
            // The engine reports tick-set changes with its next tick (`markDirty`); a flush before it, or while the loop
            // does not run (before the first `simResume`, paused), still writes the columns these ticks landed in (§5.5).
            if (cols.size > 0) diffs.markDirty(cols);
            wake();
          }
          const pending = engine === null ? 0 : engine.sim.pendingCount();
          if (pending > 0) owesQuiet = true;
          const msg: FromSim = {
            type: 'edited', id: m.id, prev: r.prev, next: r.next, dirty: r.dirty, entryAdded: r.entryAdded, entryRemoved: r.entryRemoved,
            refused: r.refused, relightMs: r.relightMs, editMs: r.editMs, limboMax: r.limboMax, subBatchMaxMs: r.subBatchMaxMs,
            gathered: r.gathered, gatheredPrev: r.gatheredPrev, gatheredNext: r.gatheredNext, pending,
            takenFluid: r.takenFluid, takenEighths: r.takenEighths,
          };
          return {
            msg,
            transfer: [
              r.prev.buffer, r.next.buffer, r.dirty.buffer, r.entryAdded.buffer, r.entryRemoved.buffer,
              r.gathered.buffer, r.gatheredPrev.buffer, r.gatheredNext.buffer,
            ] as ArrayBuffer[],
          };
        }
        case 'diff': {
          const d = readDiff(diffs, m.cx, m.cz);
          if (d === null) {
            return { msg: { type: 'diff', id: m.id, cx: m.cx, cz: m.cz, sy: new Uint8Array(0), idx: new Uint16Array(0), value: new Uint32Array(0) }, transfer: [] };
          }
          return { msg: { type: 'diff', id: m.id, cx: m.cx, cz: m.cz, sy: d.sy, idx: d.idx, value: d.value }, transfer: [d.sy.buffer, d.idx.buffer, d.value.buffer] as ArrayBuffer[] };
        }
        case 'copy': {
          // A read writes nothing, so it answers after a latch too (as `diff`).
          if (store === null) return err(m.id, 'NOT_ATTACHED', 'no attach yet');
          const r = readVolume(store, m.x0, m.y0, m.z0, m.w, m.h, m.d, m.gen);
          const transfer: ArrayBuffer[] = [];
          if (r.values !== null) transfer.push(r.values.buffer as ArrayBuffer);
          if (r.generated !== null) transfer.push(r.generated.buffer as ArrayBuffer);
          return { msg: { type: 'copied', id: m.id, values: r.values, generated: r.generated, why: r.why }, transfer };
        }
        case 'load':
        case 'flush':
        case 'record':
        case 'backup':
        case 'view':
        case 'simPause':
        case 'simResume':
          // `run` handles these; none reaches here.
          return err(idOf(raw), 'BAD_MESSAGE', `a ${m.type} out of order`);
        default: {
          const never: never = m;
          return err(id, 'BAD_MESSAGE', `no handler for ${(never as { type: string }).type}`);
        }
      }
    } catch (e) {
      // SP4b spec §2.6: a pool lock held by a failed thread is fatal, never retried.
      return err(id, e instanceof StoreCorrupt ? 'STORE_CORRUPT' : 'INTERNAL', e instanceof Error ? e.message : String(e));
    }
  };
  return {
    handle(raw, post) {
      channel = post;
      if (hadEntries.size > 0 && !stopped) postTicked(post);
      if (loading) waiting.push({ raw, post });
      else run(raw, post);
    },
    drain: () => (store === null ? 0 : store.drain()),
    stop() {
      stopped = true;
      engine?.loop.stop();
      stepWaiting.length = 0;
      if (postArmed) {
        clock.clear(postTimer);
        postArmed = false;
        postTimer = null;
      }
    },
  };
}

/** One `MemoryKV` per database name, for every handler of this module (a renewed handler finds its world again). */
const memoryKVs = new Map<string, MemoryKV>();

/**
 * The sim handler over in-memory storage, for Node (SP5b spec §6.3): the integration test's worker and the in-process
 * metrics run it, so no IndexedDB is needed; each database name has one `MemoryKV` for the module's life.
 */
export function createMemorySimHandler(): SimHandler {
  return createSimHandler({
    openKV: async (db) => {
      let kv = memoryKVs.get(db);
      if (kv === undefined) memoryKVs.set(db, (kv = createMemoryKV()));
      return kv;
    },
  });
}
