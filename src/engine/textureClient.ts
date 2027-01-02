/**
 * The page's side of the painting worker (SP8a spec §4.4): a worker of its own paints every tile once and is ended, so
 * the generation workers lose no time to it. A worker that fails or never answers rejects; the page then keeps the flat
 * colours and the world still opens.
 */
import type { PaintedTiles } from '../textures/paint';
import { parseFromTextures, type PaintTilesMsg } from '../workers/protocol';

/** How long the worker may take before the page gives it up. */
export const TEXTURES_TIMEOUT_MS = 15_000;

/** The surface of a browser `Worker` the client uses. */
export interface TextureWorkerLike {
  postMessage(m: unknown): void;
  terminate(): void;
  onmessage: ((e: { data: unknown }) => void) | null;
  onerror: ((e: unknown) => void) | null;
  /** A reply of the worker could not be deserialised. */
  onmessageerror?: ((e: unknown) => void) | null;
}

export const text = (e: unknown): string => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

/** The text of an error event: its message when it has one (a failed module load has none). */
export const eventText = (e: unknown): string => {
  const m = typeof e === 'object' && e !== null ? (e as { message?: unknown }).message : undefined;
  return typeof m === 'string' && m !== '' ? m : 'error event without a message';
};

/** The browser's module worker. Its MessageEvent carries `data`, all `TextureWorkerLike.onmessage` reads. */
const spawnModuleWorker = (): TextureWorkerLike =>
  new Worker(new URL('../workers/textures.worker.ts', import.meta.url), { type: 'module' }) as unknown as TextureWorkerLike;

/** Every tile painted in a new worker, with the worker's painting time; rejects when it fails or `timeoutMs` pass. */
export function paintTilesInWorker(o: { spawn?: () => TextureWorkerLike; timeoutMs?: number } = {}): Promise<PaintedTiles & { readonly ms: number }> {
  const timeoutMs = o.timeoutMs ?? TEXTURES_TIMEOUT_MS;
  return new Promise((resolve, reject) => {
    const worker = (o.spawn ?? spawnModuleWorker)();
    /** The only way out once the worker runs. */
    const finish = (settle: () => void): void => {
      clearTimeout(timer);
      worker.onmessage = null;
      worker.onerror = null;
      worker.onmessageerror = null;
      worker.terminate();
      settle();
    };
    const fail = (what: string): void => finish(() => reject(new Error(`the painting worker failed: ${what}`)));
    const timer = setTimeout(() => fail(`no reply within ${timeoutMs / 1000} s`), timeoutMs);
    worker.onmessage = (e) => {
      const m = parseFromTextures(e.data);
      if (m === null) fail('unexpected reply');
      else if (m.type === 'tilesFailed') fail(m.error);
      else finish(() => resolve({ levels: m.levels, ms: m.ms }));
    };
    worker.onerror = (e) => fail(eventText(e));
    worker.onmessageerror = () => fail('a reply could not be read');
    const request: PaintTilesMsg = { type: 'paintTiles' };
    try {
      worker.postMessage(request);
    } catch (e) {
      fail(`postMessage: ${text(e)}`);
    }
  });
}
