/**
 * The main thread's side of the sim worker (SP5a spec §2.1, §2.5, D17). Only `engine/` spawns workers, so this module
 * spawns `sim.worker.ts` (`createBrowserSim`) and the page calls it. It attaches the store as thread 15, posts `edits`
 * batches (a bulk one, `PACKED_MIN_EDITS` or more, packed with its arrays transferred: SP5c D28's lever 1) and `diff`
 * requests with ids and matches each reply to its request (the sim answers in order), and keeps the
 * set of columns holding entries (`hasEntries`, the read-through's test, §2.5) from each `edited` reply's changes,
 * `entryAdded` and `entryRemoved` (SP5b D20). A saved world's `load` (SP5b spec §3.3, §3.4 step 3) resolves once its
 * `loaded` reply's `entryCols` became the whole entry set, so the read-through sees every saved edit from the first D.
 * `flush` (SP5b spec §3.2) posts the state and history and resolves with the sim's `flushed`, committed or not (a KV
 * failure is a result, not the sim's); the history is the page's `HistoryWrite` (its index and only the steps not yet
 * stored, SP5c spec §5, D28's lever 3), posted as it is. `record` posts the world's changed record, which has no reply.
 * `backup` (SP5b spec §3.6) posts the copy request with the whole history (every step) and resolves with `backedUp`, ok
 * or not; `hasAnyEntries` tells the backup rule whether the world has any placed or removed block. `copy` (SP5c spec
 * §3.3, D22) posts a box read and resolves with its `copied` reply (`outside` and `unloaded` included); the reply must
 * answer a pending `copy` by id, with `values` of the box's w · h · d cells (`generated` too when asked, null when not),
 * every value a registry state with bit 7 only on water or lava (`parseFromSim`, SP7e §9.5), else it is the sim's
 * failure.
 *
 * **The tick loop** (SP7c spec §5.1, §5.4, D23): `simResume` (the seed text and params, posted at the first entry's
 * reveal and after an Apply) and `simPause` post with no reply. The sim's unsolicited `ticked` (no id) is handled before any
 * reply is matched to a request: its `entryAdded`/`entryRemoved` update the entry set in message order with the
 * replies' changes (the sim posts a pending `ticked` before any reply, so a tick that emptied a column and the edit
 * that refilled it arrive in that order and the column stays in the set), then `onTicked` gets the message. `view`
 * posts the camera column and the sim distance with the next `seq` (from 0) and resolves when a `viewed` with that
 * `seq` or a later one arrives; a `viewed` above every posted `seq` is the sim's failure. A waiting `view` resolves (it
 * never rejects) on the sim's failure and on dispose, and at once on a closed client: the page's failure path releases
 * its holds itself.
 *
 * **The sim's failure** (§2.1): an `error` event, an `error` reply of any code, or a reply the guard refuses
 * (`parseFromSim`, or one that does not answer a pending request of its kind, its batch's length, its copy's box or
 * its column, or a `viewed` above every posted `seq`). In this order: `failed` turns true, the entry set empties, the
 * worker is terminated (so no batch already queued in its port writes after its pins are released; the sim's handler
 * also refuses every batch after an `error` reply), `onFailure` runs once and synchronously (the page marks thread 15
 * dead, releases every sim pin and shows the notice), then every pending `edits`, `load`, `flush`, `backup` and `copy`
 * rejects with `SimFailed`, every pending `diff` resolves null and every pending `view` resolves, so a rejected post
 * finds its pins already released. Later `edits`, `load`s, `flush`es, `backup`s and `copy`s reject, later `diff`s
 * resolve null and later `view`s resolve at once, and a later `record`, `simPause` or `simResume` is dropped, with
 * nothing posted (autosave counts a rejected flush as not saved; the sim's own failure notice shows). `dispose`
 * terminates the worker and settles its requests the same way, without `onFailure`. The page opens a world whose
 * `load` failed without editing (SP5b spec §3.3).
 */
import { colKey } from '../core/coords';
import type { HistoryWrite, StateRecord, WorldRecord } from '../persist/saves';
import {
  packEdits, PACKED_MIN_EDITS, parseFromSim, type BackedUpMsg, type BackupMsg, type CopiedMsg, type DiffMsg, type Edit, type EditedMsg, type FlushedMsg, type LoadedMsg,
  type LoadMsg, type TickedMsg, type ToSim,
} from '../workers/protocol';
import type { ColumnDiff } from '../world/store/api';
import { SIM_THREAD } from '../world/store/reclaim';
import type { StoreHandles } from '../world/store/store';

/** The surface of a browser `Worker` the client uses (a Node `worker_threads` wrapper or a fake in tests), as `WorkerLike`. */
export interface SimWorkerLike {
  postMessage(m: unknown, transfer?: Transferable[]): void;
  onmessage: ((e: { data: unknown }) => void) | null;
  onerror: ((e: unknown) => void) | null;
  terminate(): void;
}

/** The sim failed (or the client was disposed): a pending or later `edits` rejects with this. */
export class SimFailed extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SimFailed';
  }
}

export interface SimClient {
  /** Attaches the page's shared store as thread 15; resolves on `attached`. */
  attach(h: StoreHandles): Promise<void>;
  /**
   * Loads a saved world's diffs into the sim (SP5b spec §3.3); resolves with `loaded` once the entry set is its
   * `entryCols`, rejects `SimFailed` on the sim's failure (a KV failure included).
   */
  load(m: Omit<LoadMsg, 'type' | 'id'>): Promise<LoadedMsg>;
  /**
   * Posts a batch; resolves with the sim's `edited` reply (a refusal included), rejects `SimFailed` on the sim's failure.
   * The reply's `gathered`, `gatheredPrev` and `gatheredNext` hold the voxels a one-edit take gathered (SP7d spec §9.3,
   * D23), empty otherwise; a reply that gathers voxels for a longer batch fails the client.
   */
  edits(e: readonly Edit[]): Promise<EditedMsg>;
  /** Column (cx, cz)'s entries, or null when it holds none or the sim failed (§2.5). */
  diff(cx: number, cz: number): Promise<ColumnDiff | null>;
  /**
   * Reads the box's voxels in the sim (SP5c spec §3.3, D22), and with `gen` their generated values: resolves with the
   * `copied` reply (`why` `'outside'` or `'unloaded'` included); rejects `SimFailed` on the sim's failure, as `edits`.
   */
  copy(box: { x0: number; y0: number; z0: number; w: number; h: number; d: number }, gen: boolean): Promise<CopiedMsg>;
  /**
   * Saves the open world (SP5b spec §3.2): resolves with `flushed`, ok or not; rejects `SimFailed` on the sim's failure
   * or the client's dispose, and at once on a closed client. `atStepEnd` (the autosave timer's) lets the sim wait for an
   * open water step's commit (`FlushMsg.atStepEnd`, SP7c §4.2, §5.5).
   */
  flush(state: StateRecord, history: HistoryWrite | null, atStepEnd?: boolean): Promise<FlushedMsg>;
  /** Sends the world's changed record for the next flush (no reply); nothing on a closed client. */
  record(world: WorldRecord): void;
  /**
   * Writes the pending flush and the backup copy (SP5b spec §3.6): resolves with `backedUp`, ok or not; rejects
   * `SimFailed` as `flush` does.
   */
  backup(m: Omit<BackupMsg, 'type' | 'id'>): Promise<BackedUpMsg>;
  /**
   * Posts the camera column and the effective sim distance (SP7c spec §5.1) with the next `seq` (from 0); resolves when a
   * `viewed` with that `seq` or a later one arrives (the sim re-parked by the new disc), and on the sim's failure, on
   * dispose and at once on a closed client (never rejects).
   */
  view(cx: number, cz: number, simDistance: number): Promise<void>;
  /** Stops the sim's ticks, its heap kept (SP7c spec §8.3); no reply, nothing on a closed client. */
  simPause(): void;
  /** Gives the sim its seed text and params and lets it tick (SP7c spec §5.1, §8.3, D29); no reply, nothing on a closed client. */
  simResume(seedText: string, params: unknown): void;
  /**
   * Whether the column holds entries, as the `loaded` set and the `edited` and `ticked` messages' changes tell, in
   * message order (false once the sim failed).
   */
  hasEntries(cx: number, cz: number): boolean;
  /** Whether any column holds entries: the entry set is not empty (false once the sim failed). */
  hasAnyEntries(): boolean;
  readonly failed: boolean;
  dispose(): void;
}

type Pending =
  | { readonly kind: 'load'; resolve(m: LoadedMsg): void; reject(e: Error): void }
  | { readonly kind: 'edits'; readonly n: number; resolve(m: EditedMsg): void; reject(e: Error): void }
  | { readonly kind: 'flush'; resolve(m: FlushedMsg): void; reject(e: Error): void }
  | { readonly kind: 'backup'; resolve(m: BackedUpMsg): void; reject(e: Error): void }
  | { readonly kind: 'copy'; readonly n: number; readonly gen: boolean; resolve(m: CopiedMsg): void; reject(e: Error): void }
  | { readonly kind: 'diff'; readonly cx: number; readonly cz: number; resolve(d: ColumnDiff | null): void };
/** The request kind each id-carrying reply answers. */
const REQUEST_OF: Readonly<Record<'loaded' | 'edited' | 'diff' | 'copied' | 'flushed' | 'backedUp', Pending['kind']>> = {
  loaded: 'load', edited: 'edits', diff: 'diff', copied: 'copy', flushed: 'flush', backedUp: 'backup',
};
interface AttachWait { resolve(): void; reject(e: Error): void }
/** A `view` waiting for its `viewed`. */
interface ViewWait { readonly seq: number; resolve(): void }

const text = (e: unknown): string => (e instanceof Error ? `${e.name}: ${e.message}` : typeof e === 'object' && e !== null && 'message' in e ? String(e.message) : String(e));

export function createSimClient(spawn: () => SimWorkerLike, o: { onFailure(e: Error): void; onTicked?(m: TickedMsg): void }): SimClient {
  const worker = spawn();
  const pending = new Map<number, Pending>();
  /** The attaches not answered yet, oldest first (`attached` carries no id). */
  const attaches: AttachWait[] = [];
  /** The views not answered yet, in `seq` order. */
  const views: ViewWait[] = [];
  const entries = new Set<number>();
  let nextId = 1;
  /** The next `view`'s `seq`: every `seq` below it was posted. */
  let nextSeq = 0;
  let failed = false;
  /** Failed or disposed: requests settle at once and replies are ignored. */
  let closed = false;

  /**
   * Settles every request still waiting: an attach, a load, a batch, a flush, a backup or a copy rejects with `e`, a diff
   * resolves null, a view resolves.
   */
  const settleAll = (e: SimFailed): void => {
    const waits = [...pending.values()];
    pending.clear();
    const atts = attaches.splice(0);
    const vs = views.splice(0);
    for (const a of atts) a.reject(e);
    for (const p of waits) {
      if (p.kind === 'diff') p.resolve(null);
      else p.reject(e);
    }
    for (const v of vs) v.resolve();
  };

  const fail = (why: string): void => {
    if (closed) return;
    closed = true;
    failed = true;
    entries.clear();
    const e = new SimFailed(`the sim failed: ${why}`);
    try {
      worker.terminate();
      o.onFailure(e);
    } finally {
      settleAll(e);
    }
  };

  const onReply = (data: unknown): void => {
    if (closed) return;
    const m = parseFromSim(data);
    if (m === null) return fail('a reply its guard refuses');
    if (m.type === 'error') return fail(`${m.code}: ${m.message}`);
    if (m.type === 'attached') {
      const a = attaches.shift();
      if (a === undefined) return fail('an `attached` with no attach pending');
      a.resolve();
      return;
    }
    if (m.type === 'ticked') {
      // Unsolicited (SP7c §5.1): its entry changes apply in message order, between the replies' (D23).
      for (const k of m.entryAdded) entries.add(k);
      for (const k of m.entryRemoved) entries.delete(k);
      o.onTicked?.(m);
      return;
    }
    if (m.type === 'viewed') {
      if (m.seq >= nextSeq) return fail(`a \`viewed\` of seq ${m.seq} above every posted seq (${nextSeq - 1})`);
      // Every view at or below its seq is answered; an older seq than a waiting view's resolves nothing.
      let n = 0;
      while (n < views.length && views[n]!.seq <= m.seq) n++;
      for (const v of views.splice(0, n)) v.resolve();
      return;
    }
    const p = pending.get(m.id);
    if (p === undefined || p.kind !== REQUEST_OF[m.type]) return fail(`an \`${m.type}\` reply to no pending request ${m.id} of its kind`);
    if (p.kind === 'load') {
      const r = m as LoadedMsg;
      pending.delete(m.id);
      // The DiffStore's columns after the load: the whole set (D20).
      entries.clear();
      for (const k of r.entryCols) entries.add(k);
      p.resolve(r);
      return;
    }
    if (p.kind === 'flush') {
      pending.delete(m.id);
      p.resolve(m as FlushedMsg);
      return;
    }
    if (p.kind === 'backup') {
      pending.delete(m.id);
      p.resolve(m as BackedUpMsg);
      return;
    }
    if (p.kind === 'copy') {
      const r = m as CopiedMsg;
      // `parseFromSim` checked the shape and the values; the lengths and `generated` follow the request.
      if (r.why === null && (r.values!.length !== p.n || (r.generated === null) === p.gen || (r.generated !== null && r.generated.length !== p.n))) {
        return fail(`a \`copied\` reply of ${r.values!.length} values${r.generated === null ? '' : ` and ${r.generated.length} generated`} to a copy of ${p.n}${p.gen ? ' with gen' : ''}`);
      }
      pending.delete(m.id);
      p.resolve(r);
      return;
    }
    if (p.kind === 'edits') {
      const r = m as EditedMsg;
      if (r.prev.length !== p.n) return fail(`an \`edited\` reply of ${r.prev.length} edits to a batch of ${p.n}`);
      // Only a batch of one take gathers (SP7d spec §9.3, D23).
      if (r.gatheredPrev.length > 0 && p.n !== 1) {
        return fail(`an \`edited\` reply gathering ${r.gatheredPrev.length} voxels for a batch of ${p.n}`);
      }
      pending.delete(m.id);
      for (const k of r.entryAdded) entries.add(k);
      for (const k of r.entryRemoved) entries.delete(k);
      p.resolve(r);
      return;
    }
    const d = m as DiffMsg;
    if (d.cx !== p.cx || d.cz !== p.cz) return fail(`a \`diff\` reply for (${d.cx}, ${d.cz}) to a request for (${p.cx}, ${p.cz})`);
    pending.delete(m.id);
    p.resolve(d.sy.length === 0 ? null : { sy: d.sy, idx: d.idx, value: d.value });
  };

  worker.onmessage = (e) => onReply(e.data);
  worker.onerror = (e) => fail(`an error event (${text(e)})`);

  const post = (m: ToSim, transfer?: Transferable[]): void => {
    if (transfer === undefined) worker.postMessage(m);
    else worker.postMessage(m, transfer);
  };

  return {
    attach(h) {
      if (closed) return Promise.reject(new SimFailed('the sim failed or was disposed'));
      return new Promise<void>((resolve, reject) => {
        post({ type: 'attach', handles: h, thread: SIM_THREAD });
        attaches.push({ resolve, reject });
      });
    },
    load(m) {
      if (closed) return Promise.reject(new SimFailed('the sim failed or was disposed'));
      const id = nextId++;
      return new Promise<LoadedMsg>((resolve, reject) => {
        post({ type: 'load', id, ...m });
        pending.set(id, { kind: 'load', resolve, reject });
      });
    },
    edits(e) {
      if (closed) return Promise.reject(new SimFailed('the sim failed or was disposed'));
      const id = nextId++;
      return new Promise<EditedMsg>((resolve, reject) => {
        if (e.length < PACKED_MIN_EDITS) post({ type: 'edits', id, edits: e });
        else {
          // A bulk batch goes packed, its arrays transferred (D28's lever 1): no object per edit is cloned.
          const packed = packEdits(e);
          post({ type: 'edits', id, packed }, [packed.xyz.buffer, packed.value.buffer, packed.expect.buffer, packed.revert.buffer]);
        }
        pending.set(id, { kind: 'edits', n: e.length, resolve, reject });
      });
    },
    copy(box, gen) {
      if (closed) return Promise.reject(new SimFailed('the sim failed or was disposed'));
      const id = nextId++;
      const { x0, y0, z0, w, h, d } = box;
      return new Promise<CopiedMsg>((resolve, reject) => {
        post({ type: 'copy', id, x0, y0, z0, w, h, d, gen });
        pending.set(id, { kind: 'copy', n: w * h * d, gen, resolve, reject });
      });
    },
    diff(cx, cz) {
      if (closed) return Promise.resolve(null);
      const id = nextId++;
      return new Promise<ColumnDiff | null>((resolve) => {
        post({ type: 'diff', id, cx, cz });
        pending.set(id, { kind: 'diff', cx, cz, resolve });
      });
    },
    flush(state, history, atStepEnd) {
      if (closed) return Promise.reject(new SimFailed('the sim failed or was disposed'));
      const id = nextId++;
      return new Promise<FlushedMsg>((resolve, reject) => {
        post(atStepEnd === true ? { type: 'flush', id, state, history, atStepEnd } : { type: 'flush', id, state, history });
        pending.set(id, { kind: 'flush', resolve, reject });
      });
    },
    record(world) {
      if (!closed) post({ type: 'record', world });
    },
    backup(m) {
      if (closed) return Promise.reject(new SimFailed('the sim failed or was disposed'));
      const id = nextId++;
      return new Promise<BackedUpMsg>((resolve, reject) => {
        post({ type: 'backup', id, ...m });
        pending.set(id, { kind: 'backup', resolve, reject });
      });
    },
    view(cx, cz, simDistance) {
      if (closed) return Promise.resolve();
      const seq = nextSeq++;
      return new Promise<void>((resolve) => {
        post({ type: 'view', seq, cx, cz, simDistance });
        views.push({ seq, resolve });
      });
    },
    simPause() {
      if (!closed) post({ type: 'simPause' });
    },
    simResume(seedText, params) {
      if (!closed) post({ type: 'simResume', seedText, params });
    },
    hasEntries: (cx, cz) => entries.has(colKey(cx, cz)),
    hasAnyEntries: () => entries.size > 0,
    get failed() {
      return failed;
    },
    dispose() {
      if (closed) {
        worker.terminate();
        return;
      }
      closed = true;
      entries.clear();
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
      settleAll(new SimFailed('the sim was disposed'));
    },
  };
}

/** The browser's sim: a module worker running `sim.worker.ts`, whose MessageEvent carries `data`. */
export function createBrowserSim(o: { onFailure(e: Error): void; onTicked?(m: TickedMsg): void }): SimClient {
  return createSimClient(() => new Worker(new URL('../workers/sim.worker.ts', import.meta.url), { type: 'module' }) as unknown as SimWorkerLike, o);
}
