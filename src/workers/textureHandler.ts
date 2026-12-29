/**
 * The painting worker's logic (SP8a spec §4.4), pure like `taskHandler.ts`: no `self` and no `postMessage`, and the clock
 * comes in, so `textures.worker.ts` wires it in the browser and a test calls it in Node. It never throws: every failure
 * is a `tilesFailed`.
 */
import { buildTiles } from '../textures/paint';
import type { PaintTilesMsg, TilesFailedMsg, TilesPaintedMsg } from './protocol';

const text = (e: unknown): string => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

const isPaintTiles = (m: unknown): m is PaintTilesMsg => typeof m === 'object' && m !== null && 'type' in m && m.type === 'paintTiles';

/** Paints every tile; the levels' buffers are to be transferred. */
export function handleTextures(m: unknown, now: () => number): { msg: TilesPaintedMsg | TilesFailedMsg; transfer: ArrayBuffer[] } {
  if (!isPaintTiles(m)) return { msg: { type: 'tilesFailed', error: 'malformed message' }, transfer: [] };
  try {
    const start = now();
    const { levels } = buildTiles();
    return { msg: { type: 'tilesPainted', levels, ms: now() - start }, transfer: levels.map((l) => l.buffer as ArrayBuffer) };
  } catch (e) {
    return { msg: { type: 'tilesFailed', error: text(e) }, transfer: [] };
  }
}
