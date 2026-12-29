/** The painting worker's handler and its client on the page (SP8a spec §4.4), the worker a fake that records its calls. */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { paintTilesInWorker, TEXTURES_TIMEOUT_MS, type TextureWorkerLike } from '../../src/engine/textureClient';
import { LAYER_COUNT } from '../../src/textures/layers';
import { buildTiles, LEVELS } from '../../src/textures/paint';
import { parseFromTextures, type TilesPaintedMsg } from '../../src/workers/protocol';
import { handleTextures } from '../../src/workers/textureHandler';

const fakeWorker = () => ({
  postMessage: vi.fn<(m: unknown) => void>(),
  terminate: vi.fn<() => void>(),
  onmessage: null as TextureWorkerLike['onmessage'],
  onerror: null as TextureWorkerLike['onerror'],
  onmessageerror: null as NonNullable<TextureWorkerLike['onmessageerror']> | null,
});

/** A good answer's shape; its lengths are `createTileArray`'s to check. */
const painted: TilesPaintedMsg = { type: 'tilesPainted', levels: Array.from({ length: LEVELS }, (_, k) => new Uint8Array(4).fill(k)), ms: 12.5 };

describe('paintTilesInWorker', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  test('Review Focus 1: a silent worker is given up at the time limit, ended once, and its late answer changes nothing', async () => {
    vi.useFakeTimers();
    const w = fakeWorker();
    const settled = vi.fn();
    const p = paintTilesInWorker({ spawn: () => w });
    p.then(settled, settled);
    await vi.advanceTimersByTimeAsync(TEXTURES_TIMEOUT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(p).rejects.toThrow(/15 s/);
    expect(w.terminate).toHaveBeenCalledTimes(1);
    w.onmessage?.({ data: painted });
    expect(settled).toHaveBeenCalledTimes(1);
    expect(w.terminate).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  test('a good answer resolves with its levels and ms, ends the worker once and leaves no timer', async () => {
    const w = fakeWorker();
    const p = paintTilesInWorker({ spawn: () => w });
    expect(w.postMessage.mock.calls).toEqual([[{ type: 'paintTiles' }]]);
    expect(vi.getTimerCount()).toBe(1);
    w.onmessage!({ data: painted });
    const got = await p;
    expect(got.levels).toBe(painted.levels);
    expect(got.ms).toBe(12.5);
    expect(w.terminate).toHaveBeenCalledTimes(1);
    expect([w.onmessage, w.onerror, w.onmessageerror]).toEqual([null, null, null]);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('timeoutMs replaces the limit, and the error names it', async () => {
    const w = fakeWorker();
    const p = paintTilesInWorker({ spawn: () => w, timeoutMs: 2000 });
    const refused = expect(p).rejects.toThrow(/2 s/);
    await vi.advanceTimersByTimeAsync(2000);
    await refused;
    expect(w.terminate).toHaveBeenCalledTimes(1);
  });

  test.each<readonly [string, (w: ReturnType<typeof fakeWorker>) => void, RegExp]>([
    ['tilesFailed', (w) => w.onmessage!({ data: { type: 'tilesFailed', error: 'RangeError: no such tile' } }), /RangeError: no such tile/],
    ['onerror', (w) => w.onerror!(new Error('script not found')), /script not found/],
    ['onerror without a message', (w) => w.onerror!({}), /error event without a message/],
    ['onmessageerror', (w) => w.onmessageerror!({ data: null }), /a reply could not be read/],
    ['a malformed message', (w) => w.onmessage!({ data: { ...painted, levels: painted.levels.slice(1) } }), /unexpected reply/],
  ])('%s rejects, ends the worker once and leaves no timer', async (_what, answer, why) => {
    const w = fakeWorker();
    const p = paintTilesInWorker({ spawn: () => w });
    answer(w);
    await expect(p).rejects.toThrow(why);
    expect(w.terminate).toHaveBeenCalledTimes(1);
    expect([w.onmessage, w.onerror, w.onmessageerror]).toEqual([null, null, null]);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a spawn that throws rejects and leaves no timer', async () => {
    const p = paintTilesInWorker({ spawn: () => { throw new Error('workers are refused'); } });
    await expect(p).rejects.toThrow(/workers are refused/);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a postMessage that throws rejects, ends the worker once and leaves no timer', async () => {
    const w = fakeWorker();
    w.postMessage.mockImplementation(() => { throw new Error('not cloned'); });
    await expect(paintTilesInWorker({ spawn: () => w })).rejects.toThrow(/not cloned/);
    expect(w.terminate).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('handleTextures', () => {
  test('paintTiles gives the six levels buildTiles gives, their buffers the transfer list, and the time between the two clock reads', () => {
    const times = [100, 340];
    const { msg, transfer } = handleTextures({ type: 'paintTiles' }, () => times.shift()!);
    if (msg.type !== 'tilesPainted') throw new Error(msg.error);
    expect(msg.levels).toHaveLength(6);
    expect(msg.levels.map((l) => l.length)).toEqual([32, 16, 8, 4, 2, 1].map((n) => LAYER_COUNT * n * n * 4));
    const built = buildTiles().levels;
    expect(msg.levels.map((l, k) => Buffer.compare(l, built[k]!))).toEqual([0, 0, 0, 0, 0, 0]);
    expect(msg.ms).toBe(240);
    expect(transfer).toHaveLength(6);
    transfer.forEach((b, k) => expect(b).toBe(msg.levels[k]!.buffer));
    expect(new Set(transfer).size).toBe(6);
    expect(parseFromTextures(msg)).toBe(msg);
  });

  test('any other message gives tilesFailed and transfers nothing', () => {
    for (const m of [null, undefined, 'paintTiles', [], {}, { type: 'configure' }]) {
      const { msg, transfer } = handleTextures(m, () => 0);
      expect(msg.type).toBe('tilesFailed');
      expect(transfer).toEqual([]);
      expect(parseFromTextures(msg)).toBe(msg);
    }
  });

  test('an error while painting gives tilesFailed with its text', () => {
    const { msg, transfer } = handleTextures({ type: 'paintTiles' }, () => { throw new RangeError('no clock'); });
    expect(msg).toEqual({ type: 'tilesFailed', error: 'RangeError: no clock' });
    expect(transfer).toEqual([]);
  });
});

describe('parseFromTextures', () => {
  test('six Uint8Arrays and a finite ms pass; anything else is null', () => {
    expect(parseFromTextures(painted)).toBe(painted);
    const levels = painted.levels;
    for (const bad of [
      null, 'tilesPainted', [], {}, { type: 'tilesReady' }, { ...painted, ms: NaN }, { ...painted, ms: '3' }, { ...painted, levels: undefined },
      { ...painted, levels: levels.slice(1) }, { ...painted, levels: [...levels, new Uint8Array(4)] },
      { ...painted, levels: [...levels.slice(1), new Uint16Array(4)] }, { type: 'tilesFailed' }, { type: 'tilesFailed', error: 7 },
    ]) expect(parseFromTextures(bad)).toBeNull();
  });
});
