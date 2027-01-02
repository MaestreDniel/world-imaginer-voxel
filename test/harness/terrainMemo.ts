/**
 * The terrain of a world opened more than once, generated once (SP8b1 spec §8). A test file that saves a world and opens
 * it again, or opens several over one place, had each open run the same T jobs; T was 42 of `caveSavedWorld.test.ts`' 62 s
 * of CPU. T depends on the seed and the parameters alone (the genKey), never on the saved edits, which D overlays.
 * `apply.metric.ts` and `stream.metric.ts` each run one script once per section renderer, so their second run takes its
 * columns from the first, and `clipboard.metric.ts`' E5.paste teleports away and back twice, over the same columns.
 *
 * `withTerrainMemo` wraps one worker's handler: while `sharing()` holds (an open's first fill, unless its caller shares
 * every job), a `terrain` job whose column `memo` has under the configured genKey is answered by writing that column
 * through the store's own writer (`cache.ts`' `rebuildRegion`, which throws when the store lays it out otherwise); any
 * other is generated and kept. One hit in `CHECK_EVERY` is generated all the same and compared with what was kept, so
 * every open still runs T and a T that depended on anything else would throw. With `take` false every column is
 * generated, and compared when it was kept. Every other job, a freed proto's T among them, and every job while
 * `sharing()` does not hold (after an open's first fill: an Apply, or a teleport unless the world was opened with
 * `persistWorld.ts`' `shareTeleports`) goes to the handler untouched, as does a job of another epoch, of a superseded
 * scope or on a record still held, which it refuses; their columns are not kept either. A record's versions only grow,
 * so a column written where another stood gets the ones T would leave there. The regions that the metrics compare a world
 * with (`genRegion`) never come from here. `loadRunWorker.ts` wraps a worker thread's handler with it, for the runs of
 * `loadRun.test.ts`.
 */
import { isDeepStrictEqual } from 'node:util';
import { cellOf, type ToWorker } from '../../src/workers/protocol';
import type { TaskHandler } from '../../src/workers/taskHandler';
import { REC_BLOCK_VERSION, REC_EPOCH, REC_LIGHT_VERSION, recordBase } from '../../src/world/store/columnTable';
import type { VoxelStore } from '../../src/world/store/store';
import { encodeRegionDump, parseRegionDump, rebuildRegion, type RegionCacheHeader } from './cache';

type Column = NonNullable<ReturnType<typeof parseRegionDump>>[number];

/** The columns kept, by genKey and column; one per test file (`persistWorld.ts`, `apply.metric.ts`, `stream.metric.ts`). */
export type TerrainMemo = Map<string, Column>;

/** What `withTerrainMemo` reads and keeps: a `TerrainMemo`, or `loadRunWorker.ts`' dumps, which cross threads. */
export interface ColumnMemo {
  get(key: string): Column | undefined;
  /** `dump`: `c` as the region cache encodes it (`parseColumn` reads it back). */
  set(key: string, c: Column, dump: Uint8Array): unknown;
}

/** One hit in this many is generated again and compared, the first one of each worker among them. */
export const CHECK_EVERY = 16;

/** The region-cache header of column (cx, cz) at Proto. */
const headerOf = (cx: number, cz: number): RegionCacheHeader => ({ genKey: [0, 0], srcKey: [0, 0], cx0: cx, cz0: cz, w: 1, h: 1, upTo: 'T' });

/** Column (cx, cz) from its dump; throws when the bytes are not that column's. */
export function parseColumn(dump: Uint8Array, cx: number, cz: number): Column {
  const cols = parseRegionDump(dump, headerOf(cx, cz));
  if (cols === null) throw new Error(`terrainMemo: the dump kept for column (${cx}, ${cz}) does not read as that column`);
  return cols[0]!;
}

/** `kept`'s record as T would leave it in `store` now: claimed with `epoch`, one block version after the record's last. */
function recordIn(store: VoxelStore, kept: Column, epoch: number): Int32Array {
  const { ints } = store.table;
  const base = recordBase(kept.cx, kept.cz);
  const record = Int32Array.from(kept.record);
  record[REC_EPOCH] = epoch;
  record[REC_BLOCK_VERSION] = Atomics.load(ints, base + REC_BLOCK_VERSION) + 1;
  record[REC_LIGHT_VERSION] = Atomics.load(ints, base + REC_LIGHT_VERSION);
  return record;
}

/** What T wrote: each section's entry or bytes and the aux slots, without the slots' numbers and the record's epoch. */
const written = (c: Column): unknown => [c.descriptors.map((d) => Math.min(d, 0)), c.blocks, c.fluid, c.cave, c.aux, c.auxB];

export function withTerrainMemo(h: TaskHandler, o: {
  readonly store: VoxelStore; readonly memo: ColumnMemo; sharing(): boolean; readonly take?: boolean;
}): TaskHandler {
  const { store, memo, take = true } = o;
  let epoch = -1;
  let genKey = '';
  let hits = 0;
  return {
    drain: () => h.drain(),
    handle(raw) {
      const m = raw as ToWorker;
      if (m.type !== 'terrain' || m.protoOnly === true || !o.sharing() || m.epoch !== epoch
        || Atomics.load(store.epochs.cells, cellOf('terrain')) !== m.scope || store.holder(m.cx, m.cz) !== 'free') {
        const r = h.handle(raw);
        if (r.msg.type === 'ready') ({ epoch, genKey } = r.msg);
        return r;
      }
      const { cx, cz } = m;
      const key = `${genKey}|${cx}|${cz}`;
      const kept = memo.get(key);
      if (kept !== undefined && take && hits++ % CHECK_EVERY !== 0) {
        const [ms] = rebuildRegion(store, [{ ...kept, record: recordIn(store, kept, epoch) }]);
        return { msg: { type: 'columnDone', jobId: m.jobId, epoch, job: 'terrain', cx, cz, ms: ms!, versions: null }, transfer: [] };
      }
      const r = h.handle(raw);
      if (r.msg.type === 'columnDone') {
        const dump = encodeRegionDump(store, headerOf(cx, cz));
        const now = parseColumn(dump, cx, cz);
        if (kept === undefined) memo.set(key, now, dump);
        else if (!isDeepStrictEqual(written(now), written(kept))) throw new Error(`terrainMemo: column (${cx}, ${cz}) generated again differs`);
      }
      return r;
    },
  };
}
