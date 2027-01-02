import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { probeCapabilities, probeGrowableSab, probeStoreReservation } from '../../src/engine/capabilities';
import { LAYER_COUNT } from '../../src/textures/layers';
import { evaluateCapabilities, evaluateWorldCapabilities, WORKER_TIMEOUT_MS, type CapabilityReport, type CauseCode } from '../../src/engine/capabilityRules';

const OK: CapabilityReport = {
  secureContext: true, pageIsolated: true, workerProbe: 'ok', workerIsolated: true, sabShared: true,
  growableSab: true, reservation: { blockBytes: 768 << 20, byteBytes: 512 << 20 },
  webgl2: true, multiDraw: true, timerQuery: true, maxArrayTextureLayers: 2048, maxTextureSize: 16384,
  renderer: 'Mesa Intel(R) Graphics (ADL GT2)', vendor: 'Intel', hardwareConcurrency: 20, deviceMemory: 8,
};

const codes = (r: Partial<CapabilityReport>) => {
  const e = evaluateCapabilities({ ...OK, ...r });
  return { ok: e.ok, blocking: e.blocking.map((c) => c.code), warnings: e.warnings.map((c) => c.code) };
};

describe('evaluateCapabilities', () => {
  test('everything available → ok, no causes', () => {
    expect(codes({})).toEqual({ ok: true, blocking: [], warnings: [] });
  });

  test('insecure LAN access: secure context is named first', () => {
    const r = codes({ secureContext: false, pageIsolated: false, workerProbe: 'not-isolated', workerIsolated: false, sabShared: false });
    expect(r.ok).toBe(false);
    expect(r.blocking).toEqual<CauseCode[]>(['insecure-context', 'page-not-isolated', 'worker-not-isolated', 'sab-not-shared']);
    expect(evaluateCapabilities({ ...OK, secureContext: false }).blocking[0]!.message).toMatch(/http:\/\/localhost:<port> or HTTPS/);
  });

  test('a worker that fails to load is not reported as missing headers', () => {
    expect(codes({ workerProbe: 'load-error', workerIsolated: null, sabShared: false }).blocking).toEqual(['worker-load-error', 'sab-not-shared']);
  });

  test('a worker that does not answer is reported as a timeout', () => {
    const e = evaluateCapabilities({ ...OK, workerProbe: 'timeout', workerIsolated: null, sabShared: false });
    expect(e.blocking.map((c) => c.code)).toEqual(['worker-timeout', 'sab-not-shared']);
    expect(WORKER_TIMEOUT_MS).toBe(30_000);
    expect(e.blocking[0]!.message).toBe('The first worker did not answer within 30 s: the connection may be slow. Reload the page to try again.');
  });

  test('a script that fails to load and missing headers keep their words', () => {
    const first = (r: Partial<CapabilityReport>) => evaluateCapabilities({ ...OK, ...r }).blocking[0]!.message;
    expect(first({ workerProbe: 'load-error' })).toBe('The worker script failed to load (see the browser console).');
    expect(first({ workerProbe: 'not-isolated' })).toBe('Worker scripts are missing the COOP/COEP headers.');
    expect(first({ pageIsolated: false })).toBe('The page is not cross-origin isolated: the COOP/COEP headers are missing on the page.');
  });

  test('worker without headers', () => {
    expect(codes({ workerProbe: 'not-isolated', workerIsolated: false, sabShared: false }).blocking).toEqual(['worker-not-isolated', 'sab-not-shared']);
  });

  test('no WebGL2 blocks; missing extensions only warn', () => {
    expect(codes({ webgl2: false, multiDraw: false, timerQuery: false })).toEqual({ ok: false, blocking: ['no-webgl2'], warnings: [] });
    expect(codes({ multiDraw: false, timerQuery: false })).toEqual({ ok: true, blocking: [], warnings: ['no-multi-draw', 'no-timer-query'] });
  });

  test('the ?map rules are unchanged: no growable SAB and no reservation are not its causes', () => {
    expect(codes({ growableSab: false, reservation: null })).toEqual({ ok: true, blocking: [], warnings: [] });
    expect(codes({ sabShared: false, growableSab: false, reservation: null }).blocking).toEqual(['sab-not-shared']);
  });
});

const worldCodes = (r: Partial<CapabilityReport>) => {
  const e = evaluateWorldCapabilities({ ...OK, ...r }, LAYER_COUNT);
  return { ok: e.ok, blocking: e.blocking.map((c) => c.code), warnings: e.warnings.map((c) => c.code) };
};

describe('evaluateWorldCapabilities (SP4a spec §8.5)', () => {
  test('everything available → ok, no causes', () => {
    expect(worldCodes({})).toEqual({ ok: true, blocking: [], warnings: [] });
  });

  test('no-growable-sab and no-reservation block the world page', () => {
    expect(worldCodes({ growableSab: false })).toEqual({ ok: false, blocking: ['no-growable-sab'], warnings: [] });
    expect(worldCodes({ reservation: null })).toEqual({ ok: false, blocking: ['no-reservation'], warnings: [] });
    expect(worldCodes({ growableSab: false, reservation: null }).blocking).toEqual(['no-growable-sab', 'no-reservation']);
    const e = evaluateWorldCapabilities({ ...OK, growableSab: false, reservation: null }, LAYER_COUNT);
    expect(e.blocking[0]!.message).toMatch(/grow/i);
    expect(e.blocking[1]!.message).toMatch(/192 MiB/);
  });

  test("today's blocking causes come first, in today's order", () => {
    expect(worldCodes({ pageIsolated: false, sabShared: false, growableSab: false, reservation: null, webgl2: false }).blocking)
      .toEqual(['page-not-isolated', 'sab-not-shared', 'no-webgl2', 'no-growable-sab', 'no-reservation']);
  });

  test('a card whose texture arrays hold fewer layers than the tiles take blocks the world page: 256, all WebGL2 promises, is too few', () => {
    expect(LAYER_COUNT).toBeGreaterThan(256);
    const e = evaluateWorldCapabilities({ ...OK, maxArrayTextureLayers: 256 }, LAYER_COUNT);
    expect([e.ok, e.blocking.map((c) => c.code)]).toEqual([false, ['too-few-texture-layers']]);
    expect(e.blocking[0]!.message).toContain('too few layers');
    expect(worldCodes({ maxArrayTextureLayers: LAYER_COUNT - 1 }).blocking).toEqual(['too-few-texture-layers']);
    expect(worldCodes({ maxArrayTextureLayers: LAYER_COUNT })).toEqual({ ok: true, blocking: [], warnings: [] });
    expect(worldCodes({ maxArrayTextureLayers: 2048 })).toEqual({ ok: true, blocking: [], warnings: [] });
    // Without WebGL2 the limit was never read, and only WebGL2 is named; the map draws no tiles.
    expect(worldCodes({ webgl2: false, maxArrayTextureLayers: null }).blocking).toEqual(['no-webgl2']);
    expect(codes({ maxArrayTextureLayers: 256 }).ok).toBe(true);
  });

  test('a reduced reservation does not block', () => {
    expect(worldCodes({ reservation: { blockBytes: 192 << 20, byteBytes: 128 << 20 } }).ok).toBe(true);
  });

  test('no-multi-draw is a warning whose text names RegionMesh', () => {
    const e = evaluateWorldCapabilities({ ...OK, multiDraw: false }, LAYER_COUNT);
    expect(e.ok).toBe(true);
    expect(e.warnings.map((c) => c.code)).toEqual(['no-multi-draw']);
    expect(e.warnings[0]!.message).toBe('WEBGL_multi_draw is missing: the world renders through the per-region path (RegionMesh)');
  });

  test('no-timer-query is a warning: frame timing is CPU-side only', () => {
    const e = evaluateWorldCapabilities({ ...OK, timerQuery: false }, LAYER_COUNT);
    expect(e.ok).toBe(true);
    expect(e.warnings.map((c) => c.code)).toEqual(['no-timer-query']);
    expect(e.warnings[0]!.message).toBe('GPU time unavailable; frame timing is CPU-side only');
  });
});

describe('the growable-SAB and reservation probes (SP4a spec §8.5)', () => {
  const MIB = 1 << 20;
  const RealSab = SharedArrayBuffer;
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /** A SharedArrayBuffer that refuses a maxByteLength above `limit`. */
  const refusingAbove = (limit: number) => function Sab(length: number, opts?: { maxByteLength?: number }) {
    if ((opts?.maxByteLength ?? 0) > limit) throw new RangeError('Array buffer allocation failed');
    return new RealSab(length, opts);
  };

  test('Node grows a SharedArrayBuffer and accepts the full reservation', () => {
    expect(probeGrowableSab()).toBe(true);
    expect(probeStoreReservation()).toEqual({ blockBytes: 768 * MIB, byteBytes: 512 * MIB });
  });

  test('a refused reservation halves, down to (192, 128) MiB, then null', () => {
    vi.stubGlobal('SharedArrayBuffer', refusingAbove(384 * MIB));
    expect(probeStoreReservation()).toEqual({ blockBytes: 384 * MIB, byteBytes: 256 * MIB });
    vi.stubGlobal('SharedArrayBuffer', refusingAbove(200 * MIB));
    expect(probeStoreReservation()).toEqual({ blockBytes: 192 * MIB, byteBytes: 128 * MIB });
    vi.stubGlobal('SharedArrayBuffer', refusingAbove(191 * MIB));
    expect(probeStoreReservation()).toBeNull();
  });

  test('a fixed-length SharedArrayBuffer (options ignored) or none at all reads as not growable', () => {
    vi.stubGlobal('SharedArrayBuffer', function Sab(length: number) { return new RealSab(length); });
    expect(probeGrowableSab()).toBe(false);
    vi.stubGlobal('SharedArrayBuffer', undefined);
    expect(probeGrowableSab()).toBe(false);
    expect(probeStoreReservation()).toBeNull();
  });
});

describe('the worker probe, with a false Worker', () => {
  /** A worker that does nothing until the test answers for it. */
  class FalseWorker {
    static made: FalseWorker[] = [];
    onmessage: ((e: { data: { isolated: boolean } }) => void) | null = null;
    onerror: (() => void) | null = null;
    onmessageerror: (() => void) | null = null;
    sab: SharedArrayBuffer | null = null;
    readonly terminate = vi.fn<() => void>();
    constructor() { FalseWorker.made.push(this); }
    postMessage(m: { sab: SharedArrayBuffer | null }): void { this.sab = m.sab; }
    answer(isolated: boolean): void {
      if (isolated) Atomics.store(new Int32Array(this.sab!), 0, 42);
      this.onmessage!({ data: { isolated } });
    }
  }

  beforeEach(() => {
    vi.useFakeTimers();
    FalseWorker.made = [];
    vi.stubGlobal('Worker', FalseWorker);
    vi.stubGlobal('isSecureContext', true);
    vi.stubGlobal('crossOriginIsolated', true);
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  /** Starts the probe; `report` stays null until it ends. */
  function start() {
    const p: { report: CapabilityReport | null; worker: FalseWorker } = { report: null, worker: null! };
    void probeCapabilities().then((r) => { p.report = r; });
    p.worker = FalseWorker.made[0]!;
    return p;
  }
  /** The causes the worker alone gives (the false page has no WebGL2). */
  const causes = (r: CapabilityReport) => evaluateWorldCapabilities({ ...OK, workerProbe: r.workerProbe, workerIsolated: r.workerIsolated, sabShared: r.sabShared }, LAYER_COUNT);

  test('an answer after 12 s starts the page', async () => {
    const p = start();
    await vi.advanceTimersByTimeAsync(12_000);
    expect(p.report).toBeNull();
    p.worker.answer(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(p.report).toMatchObject({ workerProbe: 'ok', workerIsolated: true, sabShared: true });
    expect(causes(p.report!).ok).toBe(true);
    expect(p.worker.terminate).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  test('no answer in 30 s is a timeout: the worker stopped, no timer left, and a late answer changes nothing', async () => {
    const p = start();
    await vi.advanceTimersByTimeAsync(WORKER_TIMEOUT_MS - 1);
    expect(p.report).toBeNull();
    expect(p.worker.terminate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(p.report).toMatchObject({ workerProbe: 'timeout', workerIsolated: null, sabShared: false });
    expect(causes(p.report!).blocking[0]!.code).toBe('worker-timeout');
    expect(p.worker.terminate).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
    p.worker.answer(true);
    await vi.advanceTimersByTimeAsync(0);
    expect(p.report!.workerProbe).toBe('timeout');
    expect(p.worker.terminate).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['a script that fails to load', (w: FalseWorker) => w.onerror!(), 'worker-load-error'],
    ['a message it cannot read', (w: FalseWorker) => w.onmessageerror!(), 'worker-load-error'],
    ['a worker without its headers', (w: FalseWorker) => w.answer(false), 'worker-not-isolated'],
  ] as const)('%s is told at once', async (_name, end, code) => {
    const p = start();
    end(p.worker);
    await vi.advanceTimersByTimeAsync(0);
    expect(causes(p.report!).blocking.map((c) => c.code)).toEqual([code, 'sab-not-shared']);
    expect(p.worker.terminate).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  test.each([
    ['a page without its headers', true, ['page-not-isolated', 'sab-not-shared', 'no-webgl2']],
    ['an insecure context', false, ['insecure-context', 'page-not-isolated', 'sab-not-shared', 'no-webgl2']],
  ] as const)('%s is told at once: no worker is asked', async (_name, secure, blocking) => {
    vi.stubGlobal('isSecureContext', secure);
    vi.stubGlobal('crossOriginIsolated', false);
    const p = start();
    await vi.advanceTimersByTimeAsync(0);
    expect(p.report).toMatchObject({ secureContext: secure, pageIsolated: false, workerProbe: 'not-tried', workerIsolated: null, sabShared: false });
    expect(evaluateCapabilities(p.report!).blocking.map((c) => c.code)).toEqual(blocking);
    expect(FalseWorker.made).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
