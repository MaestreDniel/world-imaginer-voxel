/**
 * B3's regular grid in worker threads (`caveZoneGridThreaded`, caveSites.ts; SP8b1 spec §8): a harness entry
 * (`nodeWorker.ts`' contract: it exports `createTaskHandler()`, whose `handle(message)` returns `{msg, transfer}`, and
 * imports no `node:` module), answering `{ type: 'rows', seed, params, options, j0, j1 }` with the picker's biomes over
 * those lattice rows (`caveZoneRows`).
 */
import type { Params } from '../../src/core/params/schema';
import { caveZoneRows, type ZoneGridOptions } from './caveZones';

/** A strip of the grid's rows to read. */
export interface ZoneRowsMsg {
  readonly type: 'rows';
  readonly seed: string;
  readonly params: Params;
  readonly options: ZoneGridOptions;
  readonly j0: number;
  readonly j1: number;
}

export type ZoneRowsReply =
  | { readonly type: 'read'; readonly biomes: Uint8Array[] }
  | { readonly type: 'error'; readonly message: string };

export function createTaskHandler(): { handle(raw: unknown): { msg: ZoneRowsReply; transfer: [] } } {
  return {
    handle(raw) {
      try {
        const m = raw as Partial<ZoneRowsMsg>;
        if (m.type !== 'rows') throw new Error(`cave zone worker: unknown message '${String(m.type)}'`);
        const { seed, params, options, j0, j1 } = raw as ZoneRowsMsg;
        return { msg: { type: 'read', biomes: caveZoneRows(seed, params, options, j0, j1) }, transfer: [] };
      } catch (e) {
        return { msg: { type: 'error', message: e instanceof Error ? `${e.name}: ${e.message}\n${e.stack ?? ''}` : String(e) }, transfer: [] };
      }
    },
  };
}
