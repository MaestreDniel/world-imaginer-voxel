/**
 * C7's carver paths in worker threads (`scanCarverPathsThreaded`, caveSites.ts; SP8b1 spec §8): a harness entry
 * (`nodeWorker.ts`' contract, as `caveZoneWorker.ts`), answering `{ type: 'paths', c, kind, i0, i1 }` with
 * `scanCarverPaths`' counts.
 */
import type { CarverKind } from '../../src/gen/caves/carvers';
import { scanCarverPaths, type PathScan } from './carverPathScan';

/** A slice of one case's and kind's sources to scan. */
export interface PathsMsg {
  readonly type: 'paths';
  readonly c: number;
  readonly kind: CarverKind;
  readonly i0: number;
  readonly i1: number;
}

export type PathsReply =
  | { readonly type: 'scanned'; readonly scan: PathScan }
  | { readonly type: 'error'; readonly message: string };

export function createTaskHandler(): { handle(raw: unknown): { msg: PathsReply; transfer: [] } } {
  return {
    handle(raw) {
      try {
        const m = raw as Partial<PathsMsg>;
        if (m.type !== 'paths') throw new Error(`carver path worker: unknown message '${String(m.type)}'`);
        const { c, kind, i0, i1 } = raw as PathsMsg;
        return { msg: { type: 'scanned', scan: scanCarverPaths(c, kind, i0, i1) }, transfer: [] };
      } catch (e) {
        return { msg: { type: 'error', message: e instanceof Error ? `${e.name}: ${e.message}\n${e.stack ?? ''}` : String(e) }, transfer: [] };
      }
    },
  };
}
