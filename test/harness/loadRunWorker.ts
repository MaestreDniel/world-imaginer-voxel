/**
 * `loadRun.ts`' worker when a test file's runs share their terrain (SP8b1 spec §8): the real task handler inside
 * `withTerrainMemo` (terrainMemo.ts), which answers a T job with the column an earlier run kept, one hit in `CHECK_EVERY`
 * generated all the same and compared. Each run has its own worker threads, so the columns cross them as dumps in shared
 * memory: the run hands over those kept so far before anything else (`KeepMsg`), and the reply of a T job that generated
 * a new one carries it back (`KeptReply`). Built with `nodeWorker.ts`' `node`: the region cache's codec imports `node:fs`.
 */
import type { ToWorker } from '../../src/workers/protocol';
import { createTaskHandler as createRealHandler, type TaskHandler } from '../../src/workers/taskHandler';
import { attachStore } from '../../src/world/store/store';
import { parseColumn, withTerrainMemo } from './terrainMemo';

/** A T column kept: its dump, over a `SharedArrayBuffer`. */
export interface KeptColumn { readonly cx: number; readonly cz: number; readonly dump: Uint8Array }
/** The columns a test file's runs keep, by `withTerrainMemo`'s key. */
export type KeptColumns = Map<string, KeptColumn>;
/** The first message of a worker, answered by none. */
export interface KeepMsg { readonly type: 'keep'; readonly columns: KeptColumns }
/** What a reply carries beside its message when its job generated a column not kept yet. */
export interface KeptReply { readonly kept?: { readonly key: string; readonly column: KeptColumn } }

type Reply = ReturnType<TaskHandler['handle']>;

export function createTaskHandler(): { handle(raw: unknown): Reply | undefined; drain(): number } {
  const real = createRealHandler();
  let h: TaskHandler = real;
  let columns: KeptColumns = new Map();
  let made: KeptReply['kept'];
  return {
    drain: () => h.drain(),
    handle(raw) {
      const m = raw as ToWorker | KeepMsg;
      if (m.type === 'keep') {
        columns = m.columns;
        return undefined;
      }
      made = undefined;
      const r = h.handle(raw);
      if (m.type === 'attach' && r.msg.type === 'attached' && h === real) {
        h = withTerrainMemo(real, {
          store: attachStore(m.handles, m.thread),
          memo: {
            get(key) {
              const c = columns.get(key);
              return c === undefined ? undefined : parseColumn(c.dump, c.cx, c.cz);
            },
            set(key, c, bytes) {
              const dump = new Uint8Array(new SharedArrayBuffer(bytes.length));
              dump.set(bytes);
              made = { key, column: { cx: c.cx, cz: c.cz, dump } };
            },
          },
          // A run is one fill after another on a store of its own, and no column of it is freed.
          sharing: () => true,
        });
      }
      return made === undefined ? r : { ...r, msg: Object.assign(r.msg, { kept: made }) };
    },
  };
}
