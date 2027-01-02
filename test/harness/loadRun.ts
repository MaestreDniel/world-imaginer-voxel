/**
 * The load harness (SP7f spec §15: "Loading at RD 12 and 16 within +12 % of CPU and +20 MB of today"): the real
 * streaming coordinator and the real pool on Node workers, wired as `test/integration/streaming.test.ts` wires them,
 * but keeping every proto, as the page does, from an empty store to the first fill around column (0, 0) of seed '42'.
 * `test/tools/loadCost.ts` runs it in fresh processes and prints the figures; `test/integration/loadRun.test.ts` checks
 * it on a small disc.
 *
 * - **CPU** is the whole process's (`process.cpuUsage`, every worker thread included) from the first `update`, so the
 *   worker bundle's build and the pool's configure do not count.
 * - **Store** is the slots in use × the slot bytes of both pools at the end, in MiB (the pools grow in larger steps, so
 *   their size would hide a small change).
 * - With `moveColumns` the camera then flies that many columns east, one at a time, each step filled, no longer strict
 *   (as the page after its reveal): the columns left behind stay held, so this reads the store a moving player needs.
 * - With `terrain` (only `loadRun.test.ts` sets it, SP8b1 spec §8) the workers are `loadRunWorker.ts`': a T job whose column
 *   an earlier run kept there is answered with it (`terrainMemo.ts`), so the run's CPU is not a load's. Every job still
 *   goes through the pool and every column into the store.
 * - A store too small for the run fails it: the first `StoreFull` throws with the coordinator's count in the message (in
 *   the first, strict fill it arrives as the coordinator's fatal error, which names STORE_FULL).
 * - A worker that fails fails the run, with its error's text. No longer strict, the coordinator would give its job to
 *   another worker, and a kept column that differs (`terrainMemo.ts`) could pass unseen.
 */
import { Worker } from 'node:worker_threads';
import { resolveProfile, type ProfileId } from '../../src/core/params/profiles';
import type { StoreReservation } from '../../src/engine/capabilityRules';
import { createCoordinator, createCoordinatorCounts, worldJobsOf } from '../../src/engine/coordinator';
import { createThrottle } from '../../src/engine/throttle';
import { createWorkerPool, type WorkerLike } from '../../src/engine/workerPool';
import { createStore } from '../../src/world/store/store';
import type { KeepMsg, KeptColumns, KeptReply } from './loadRunWorker';
import { buildNodeTaskWorker } from './nodeWorker';

const MiB = 1 << 20;
/** The full reservation, the page's first try (`probeStoreReservation`). */
const FULL: StoreReservation = { blockBytes: 768 * MiB, byteBytes: 512 * MiB };
/** One frame's turn of the event loop, in ms. */
const FRAME_MS = 2;
/**
 * Each fill's deadline, in ms (RD 16 on 6 workers takes about 8 s here): 20 s under the integration project's timeout, which
 * each case of `loadRun.test.ts` has for its own runs, so a fill that stalls in a case's first 20 s fails with its own message.
 */
const FILL_MS = 100_000;

export interface LoadRun {
  rd: number;
  workers: number;
  cpuMs: number;
  wallMs: number;
  /** Slots in use × slot bytes, both pools, in MiB. */
  storeMB: number;
  /** The columns of the last centre's sets done, per stage. */
  columns: { T: number; D: number; L: number; MESH: number };
  /** The coordinator's `storeFull` count: 0, since a run that meets a full store throws. */
  storeFull: number;
}

/** The two workers' scripts, each built once per process: runs side by side share them. */
const SCRIPTS: { real: Promise<string> | null; keeping: Promise<string> | null } = { real: null, keeping: null };
const realScript = (): Promise<string> => (SCRIPTS.real ??= buildNodeTaskWorker('loadRun'));
const keepingScript = (): Promise<string> => (SCRIPTS.keeping ??= buildNodeTaskWorker('loadRunKeeping', { entry: 'test/harness/loadRunWorker.ts', node: true }));

export async function loadRun(o: {
  rd: number; workers: number; profile?: ProfileId; reservation?: StoreReservation; moveColumns?: number; terrain?: KeptColumns;
}): Promise<LoadRun> {
  const { terrain } = o;
  const script = await (terrain === undefined ? realScript() : keepingScript());
  const threads: Worker[] = [];
  /** A worker_threads Worker behind the browser Worker's surface that the pool uses. */
  const spawn = (): WorkerLike => {
    const w = new Worker(script);
    threads.push(w);
    if (terrain !== undefined) w.postMessage({ type: 'keep', columns: terrain } satisfies KeepMsg);
    const like: WorkerLike = {
      postMessage: (msg, transfer) => { w.postMessage(msg, transfer as never); },
      onmessage: null,
      onerror: null,
      terminate: () => { void w.terminate(); },
    };
    w.on('message', (data: unknown) => {
      const kept = terrain === undefined ? undefined : (data as KeptReply).kept;
      if (kept !== undefined) terrain!.set(kept.key, kept.column);
      like.onmessage?.({ data });
    });
    w.on('error', (e: unknown) => like.onerror?.(e));
    return like;
  };
  const { blockBytes, byteBytes } = o.reservation ?? FULL;
  const store = createStore({ shared: true, maxBlockBytes: blockBytes, maxByteBytes: byteBytes });
  let failed: string | null = null;
  const pool = createWorkerPool(o.workers, spawn, {
    epochCells: store.epochs.cells, onWorkerDead: (t) => store.markDead(t), onFailure: (e) => { failed ??= e.message; },
  });
  try {
    await pool.attachStore(store.handles());
    const ready = await pool.configure('42', resolveProfile(o.profile ?? 'default'));
    if (ready.type !== 'ready') throw new Error(`loadRun: the configure answered ${ready.type}`);
    let fatal: string | null = null;
    let full = false;
    const coordinator = createCoordinator({
      jobs: worldJobsOf(pool),
      store,
      sink: { stage() {}, unstage: () => false, remove() {} },
      // As the page: max(1, N − 1); nothing feeds it, so the cap stays at its maximum.
      throttle: createThrottle({ max: Math.max(1, o.workers - 1) }),
      rd: o.rd,
      rdMax: o.rd,
      retainAllProtos: true,
      strict: true,
      generation: pool.epoch,
      epoch: 1,
      onEvent: (e) => {
        if (e.kind === 'fatal') fatal = e.message;
        else if (e.kind === 'storeFull') full = true;
      },
    });
    const fillAt = async (cx: number): Promise<void> => {
      const end = performance.now() + FILL_MS;
      for (;;) {
        coordinator.update({ x: cx * 16, z: 0, yawDeg: 45 });
        store.drain();
        await new Promise((r) => setTimeout(r, FRAME_MS));
        if (failed !== null) throw new Error(`loadRun: at (${cx}, 0), ${failed}`);
        if (fatal !== null) throw new Error(`loadRun: fatal at (${cx}, 0): ${fatal}`);
        if (full) throw new Error(`loadRun: storeFull ${coordinator.counts(createCoordinatorCounts()).storeFull} at (${cx}, 0), RD ${o.rd}`);
        if (coordinator.firstFill()) return;
        if (performance.now() > end) throw new Error(`loadRun: (${cx}, 0) not filled after ${FILL_MS} ms`);
      }
    };
    const t0 = performance.now();
    const cpu0 = process.cpuUsage();
    await fillAt(0);
    coordinator.setStrict(false);
    for (let cx = 1; cx <= (o.moveColumns ?? 0); cx++) await fillAt(cx);
    const cpu = process.cpuUsage(cpu0);
    const wallMs = performance.now() - t0;
    const c = coordinator.counts(createCoordinatorCounts());
    const inUse = [store.blockPool, store.bytePool].reduce((n, p) => n + (p.slotCount() - p.freeCount()) * p.slotBytes, 0);
    coordinator.dispose();
    return {
      rd: o.rd, workers: o.workers, cpuMs: (cpu.user + cpu.system) / 1000, wallMs, storeMB: inUse / MiB,
      columns: { T: c.T.done, D: c.D.done, L: c.L.done, MESH: c.MESH.done }, storeFull: c.storeFull,
    };
  } finally {
    pool.terminate();
    await Promise.all(threads.map((w) => w.terminate()));
  }
}
