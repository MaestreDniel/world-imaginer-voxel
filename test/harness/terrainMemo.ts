/**
 * The terrain of a world opened more than once, generated once (SP8b1 spec §8). A test file that saves a world and opens
 * it again, or opens several over one place, had each open run the same T jobs; T was 42 of `caveSavedWorld.test.ts`' 62 s
 * of CPU. T depends on the seed and the parameters alone (the genKey), never on the saved edits, which D overlays.
 *
 * `withTerrainMemo` wraps one worker's handler: while `filling()` holds (an open's first fill), a `terrain` job whose
 * column `memo` has under the configured genKey is answered by writing that column through the store's own writer
 * (`cache.ts`' `rebuildRegion`, which throws when the store lays it out otherwise); any other is generated and kept. One
 * hit in `CHECK_EVERY` is generated all the same and compared with what was kept, so every open still runs T and a T
 * that depended on anything else would throw. Every other job, and every job after the first fill (an Apply, a teleport,
 * a freed proto), goes to the handler untouched, as does a job of another epoch or a superseded scope, which it refuses;
 * their columns are not kept either (a column regenerated in place carries that store's versions). The regions that the
 * metrics compare a world with (`genRegion`) never come from here. `loadRunWorker.ts` wraps a worker thread's handler with
 * it, for the runs of `loadRun.test.ts`.
 */
import { isDeepStrictEqual } from 'node:util';
import { cellOf, type ToWorker } from '../../src/workers/protocol';
import type { TaskHandler } from '../../src/workers/taskHandler';
import { REC_EPOCH } from '../../src/world/store/columnTable';
import type { VoxelStore } from '../../src/world/store/store';
import { encodeRegionDump, parseRegionDump, rebuildRegion, type RegionCacheHeader } from './cache';

type Column = NonNullable<ReturnType<typeof parseRegionDump>>[number];

/** The columns kept, by genKey and column; one per test file (`persistWorld.ts`). */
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

/** What T wrote: each section's entry or bytes and the aux slots, without the slots' numbers and the record's epoch. */
const written = (c: Column): unknown => [c.descriptors.map((d) => Math.min(d, 0)), c.blocks, c.fluid, c.cave, c.aux, c.auxB];

export function withTerrainMemo(h: TaskHandler, o: { readonly store: VoxelStore; readonly memo: ColumnMemo; filling(): boolean }): TaskHandler {
  const { store, memo } = o;
  let epoch = -1;
  let genKey = '';
  let hits = 0;
  return {
    drain: () => h.drain(),
    handle(raw) {
      const m = raw as ToWorker;
      if (m.type !== 'terrain' || m.protoOnly === true || !o.filling() || m.epoch !== epoch
        || Atomics.load(store.epochs.cells, cellOf('terrain')) !== m.scope) {
        const r = h.handle(raw);
        if (r.msg.type === 'ready') ({ epoch, genKey } = r.msg);
        return r;
      }
      const { cx, cz } = m;
      const key = `${genKey}|${cx}|${cz}`;
      const kept = memo.get(key);
      if (kept !== undefined && hits++ % CHECK_EVERY !== 0) {
        const [ms] = rebuildRegion(store, [{ ...kept, record: kept.record.with(REC_EPOCH, epoch) }]);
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
