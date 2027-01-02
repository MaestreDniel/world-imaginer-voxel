import { expect } from 'vitest';
import { colKey, colKeyCx, colKeyCz } from '../../src/core/coords';
import { DEFAULTS } from '../../src/core/params/defaults';
import {
  createCoordinator, createCoordinatorCounts, worldJobsOf, type StreamCamera, type StreamEvent,
} from '../../src/engine/coordinator';
import { KEEP_VOXELS_EXTRA } from '../../src/engine/rings';
import { createSimClient } from '../../src/engine/simClient';
import { createThrottle } from '../../src/engine/throttle';
import { createWorkerPool } from '../../src/engine/workerPool';
import { createEditLatency } from '../../src/ui/world/editLatency';
import { createEditPath } from '../../src/ui/world/editPath';
import { createMemorySimHandler } from '../../src/workers/simHandler';
import { WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, GLASS, ICE, STONE, TORCH } from '../../src/world/blocks/index';
import { createStore } from '../../src/world/store/store';
import { LADDERS, now, PROBLEMS, set, val, valueAt, WALL_TORCHES } from '../harness/editCases';
import { inProcessWorker } from '../harness/inProcessPool';
import { inProcessSimWorker } from '../harness/inProcessSim';
import { freshLightMismatches } from '../harness/lightCheck';
import { currentTier, metricTest } from '../harness/metric';
import { testRng } from '../harness/stats';

/**
 * E5's session part (SP5a spec §6.1, D26; master §6.4), in `edit.metric.ts` beside L3 until SP8b1 (its spec §8). It reads
 * no variable of CI's shards, so a slice shard runs it whole (`metricShards.mjs`).
 *
 * - **The script** (`sessionStale`, `sessionLightMismatches`, max 0; `.out/E5.session.json`): the real
 *   coordinator (`retainAllProtos`, strict until the first fill, then `setStrict(false)`, as the page), the real pool
 *   (`createWorkerPool(2, inProcessWorker)`) and the real sim handler in process (`inProcessSimWorker`), answering
 *   after a seeded delay of 0-20 ms, with `worldJobsOf(pool, sim)` (D's read-through), on a shared store at RD 4 (fast
 *   and quick) or 6 (full), the edits posted through the page's `createEditPath` (its gate, pins and `markEdited`). A frame is one
 *   `update`, one turn of the event loop (the workers and the sim answer on timers) and the store's drain; the sink
 *   takes the payloads and draws nothing. The script: the first fill at the spawn; 20 edits near it (torches among
 *   them, some on a column border or corner), one posted per frame while the earlier ones are in flight; a teleport
 *   640 columns east (a multiple of the torus: every new T waits on an old column's record) until the edited columns'
 *   3 × 3s are freed and the disc is filled; back until filled; **the race:** an edit posted with a 20 ms reply, then
 *   the teleport in the same frame, the same way out and back; **the neighbour:** a torch on the east border of the
 *   spawn's column, then the camera rd + 6 columns west, so that the column across that border (with its two diagonal
 *   neighbours, the disc's edge being straight there) leaves keepVoxels and is freed while the torch's column stays,
 *   then back until filled, so the neighbour is regenerated beside the torch. After each return every edited voxel is
 *   read against its latest accepted value (`sessionStale` counts those that differ) and every column of each edited
 *   3 × 3 against a fresh `lightRegion` (`sessionLightMismatches` counts the voxels that differ).
 * - **Recorded:** E5's frames, its edit drops and the comparison time.
 */
const MiB = 1 << 20;
const TIER = currentTier();
/**
 * E5's render distance, edits and the teleport (spec §6.1: RD 4 on the fast tier, 6 otherwise). The quick tier runs
 * RD 4 too: the plan's prototype timing (SP5a Task 36) measured the file at 59 s on quick with RD 6, above its 50 s,
 * and the plan's first step is E5's RD on quick down to 4.
 */
const E5_RD = TIER === 'full' ? 6 : 4;
const E5_EDITS = 20;
const E5_TELEPORT_COLUMNS = 640;
/** E5's reply delay: seeded 0 … 20 ms, 20 ms for the race. */
const E5_DELAY_MAX = 20;
/** A leg that has not settled after this many frames is a stall: the run fails. */
const FRAMES_MAX = 50_000;

const turn = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

interface E5Result {
  readonly values: Record<string, number>;
  readonly problems: string[];
}

async function measureE5(): Promise<E5Result> {
  const t0 = now();
  const store = createStore({ shared: true, maxBlockBytes: 256 * MiB, maxByteBytes: 256 * MiB });
  const pool = createWorkerPool(2, inProcessWorker, { epochCells: store.epochs.cells, onWorkerDead: (t) => store.markDead(t) });
  const delays = testRng(0xe5);
  /** The race's delay, while set. */
  let forced: number | null = null;
  const delay = (): number => forced ?? delays() % (E5_DELAY_MAX + 1);
  let simFailure: Error | null = null;
  const sim = createSimClient(() => inProcessSimWorker(createMemorySimHandler(), delay), { onFailure(e) { simFailure = e; } });
  const problems: string[] = [];
  const report = (s: string): void => {
    if (problems.length < PROBLEMS) problems.push(s);
  };
  const events: StreamEvent[] = [];
  let frames = 0;
  let checks = 0;
  let sessionStale = 0;
  let sessionLightMismatches = 0;
  let refusedEdits = 0;
  let compareMs = 0;
  let disposeCoordinator = (): void => {};
  try {
    await pool.attachStore(store.handles());
    expect((await pool.configure('42', DEFAULTS)).type).toBe('ready');
    await sim.attach(store.handles());
    const spawn = await pool.spawn();
    const coordinator = createCoordinator({
      jobs: worldJobsOf(pool, sim),
      store,
      // The sink takes the payloads and draws nothing: E5 reads the store.
      sink: { stage() {}, unstage: () => false, remove() {} },
      throttle: createThrottle({ max: Math.max(1, pool.size - 1) }),
      rd: E5_RD,
      rdMax: E5_RD,
      retainAllProtos: true,
      strict: true,
      generation: pool.epoch,
      epoch: 1,
      onEvent: (e) => { events.push(e); },
    });
    disposeCoordinator = () => coordinator.dispose();
    const path = createEditPath({ sim, coordinator, latency: createEditLatency(), now, notices: { show() {}, hide() {} } });

    const C0: [number, number] = [Math.floor(spawn.x / 16), Math.floor(spawn.z / 16)];
    let cam: StreamCamera = { x: C0[0] * 16 + 8, z: C0[1] * 16 + 8, yawDeg: 0 };
    const moveTo = (cx: number, cz: number): void => { cam = { x: cx * 16 + 8, z: cz * 16 + 8, yawDeg: 0 }; };
    const frame = async (): Promise<void> => {
      coordinator.update(cam);
      await turn();
      const e = events.find((x) => x.kind !== 'skipped') ?? events[0];
      if (e !== undefined) throw new Error(`E5: ${e.kind === 'fatal' ? `fatal: ${e.message}` : e.kind === 'skipped' ? `skipped (${e.cx}, ${e.cz})` : `storeFull (lower to ${e.lowerRd})`}`);
      if (simFailure !== null) throw new Error(`E5: ${(simFailure as Error).message}`);
      store.drain();
      frames++;
    };
    const until = async (done: () => boolean, what: string): Promise<void> => {
      for (let i = 0; i < FRAMES_MAX; i++) {
        await frame();
        if (done()) return;
      }
      throw new Error(`E5: ${what}: not settled after ${FRAMES_MAX} frames`);
    };

    /** The latest accepted value of each edited voxel ("x,y,z" → value). */
    const latest = new Map<string, number>();
    /** The edited columns (colKeys). */
    const edited = new Set<number>();
    /** Posts one edit through the page's path; its outcome recorded when it comes. */
    const post = (x: number, y: number, z: number, value: number, what: string): Promise<void> => {
      const e = set(x, y, z, value, valueAt(store, x, y, z));
      return path.post([e]).then((o) => {
        if (o.ok) {
          latest.set(`${x},${y},${z}`, value);
          edited.add(colKey(x >> 4, z >> 4));
        } else {
          refusedEdits++;
          if (problems.length < PROBLEMS) problems.push(`${what} at (${x}, ${y}, ${z}): refused '${o.why}'`);
        }
      });
    };
    /** Every edited voxel against its latest value, every edited 3 × 3 against a fresh `lightRegion`. */
    const check = (what: string): void => {
      checks++;
      for (const [k, v] of latest) {
        const [x, y, z] = k.split(',').map(Number) as [number, number, number];
        const got = valueAt(store, x, y, z);
        if (got === v) continue;
        sessionStale++;
        if (problems.length < PROBLEMS) problems.push(`${what}: (${x}, ${y}, ${z}) reads ${got >> 8}/${got & 255} ≠ its latest ${v >> 8}/${v & 255} (state/fluid)`);
      }
      const t = now();
      sessionLightMismatches += freshLightMismatches(store, edited, report, what);
      compareMs += now() - t;
    };
    /** The edited columns' 3 × 3s all left the store (their records freed or taken by the columns 640 east). */
    const oldPlaceFreed = (): boolean => {
      for (const k of edited) {
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (store.holder(colKeyCx(k) + dx, colKeyCz(k) + dz) === 'self') return false;
      }
      return true;
    };
    /** Out 640 columns east until the old place is freed and the disc filled, then back until filled. */
    const outAndBack = async (what: string): Promise<void> => {
      await until(() => !path.pending() && oldPlaceFreed() && coordinator.firstFill(), `${what}: the teleport`);
      moveTo(C0[0], C0[1]);
      await until(() => coordinator.firstFill(), `${what}: back`);
    };

    // The first fill at the spawn (strict), then the page's setting.
    await until(() => coordinator.firstFill(), 'the first fill');
    coordinator.setStrict(false);

    // 20 edits near the spawn, one posted per frame: torches among them, some on a column border or a corner.
    const next = testRng(0x5e55);
    const kinds: ReadonlyArray<() => number> = [
      () => val(TORCH), () => val(STONE), () => val(GLASS), () => val(AIR), () => val(TORCH), () => val(ICE),
      () => val(WALL_TORCHES[next() % 4]!), () => val(LADDERS[next() % 4]!, WATER_SOURCE), () => val(AIR, WATER_SOURCE), () => val(TORCH),
    ];
    const BORDER = [0, 15];
    const pending: Array<Promise<void>> = [];
    const taken = new Set<string>();
    for (let n = 0; pending.length < E5_EDITS; n++) {
      const cx = C0[0] - 1 + (next() % 3);
      const cz = C0[1] - 1 + (next() % 3);
      // Every third on a border, every sixth on a corner.
      const lx = n % 3 === 0 ? BORDER[next() % 2]! : next() % 16;
      const lz = n % 6 === 0 ? BORDER[next() % 2]! : next() % 16;
      const x = 16 * cx + lx;
      const z = 16 * cz + lz;
      const kind = kinds[n % kinds.length]!;
      const s = store.heightAt('worldSurface', x, z)!;
      const value = kind();
      const y = value === val(AIR) ? s - 1 : s;
      if (taken.has(`${x},${y},${z}`)) continue;
      taken.add(`${x},${y},${z}`);
      pending.push(post(x, y, z, value, `edit ${n}`));
      await frame();
    }
    await until(() => !path.pending(), 'the edits\' replies');
    await Promise.all(pending);
    check('after the edits');

    // The teleport and back.
    moveTo(C0[0] + E5_TELEPORT_COLUMNS, C0[1]);
    await outAndBack('the teleport');
    check('after the teleport and back');

    // The race: an edit with a 20 ms reply, then the teleport in the same frame.
    {
      const x = 16 * C0[0] + 7;
      const z = 16 * C0[1] + 7;
      const y = store.heightAt('worldSurface', x, z)!;
      forced = E5_DELAY_MAX;
      const raced = post(x, y, z, val(TORCH), 'the race');
      forced = null;
      moveTo(C0[0] + E5_TELEPORT_COLUMNS, C0[1]);
      await outAndBack('the race');
      await raced;
      expect(latest.get(`${x},${y},${z}`), 'the race\'s edit was accepted').toBe(val(TORCH));
      check('after the race');
    }

    // The neighbour: a torch on the east border of the spawn's column; the column east of it leaves keepVoxels alone
    // (with its diagonal neighbours) and is regenerated beside the torch.
    let neighbourRegenerated = 0;
    {
      const x = 16 * C0[0] + 15;
      const z = 16 * C0[1] + 8;
      const y = store.heightAt('worldSurface', x, z)!;
      const placedTorch = post(x, y, z, val(TORCH), 'the neighbour\'s torch');
      await until(() => !path.pending(), 'the neighbour\'s torch');
      await placedTorch;
      moveTo(C0[0] - (E5_RD + KEEP_VOXELS_EXTRA), C0[1]);
      await until(() => store.holder(C0[0] + 1, C0[1]) !== 'self', 'the neighbour freed');
      expect(store.holder(C0[0], C0[1]), 'the torch\'s column stays').toBe('self');
      for (const [dx, dz] of [[-1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]] as const) {
        expect(store.holder(C0[0] + dx, C0[1] + dz), `(${dx}, ${dz}) of the torch's 3 × 3 stays`).toBe('self');
      }
      moveTo(C0[0], C0[1]);
      await until(() => coordinator.firstFill(), 'the neighbour: back');
      if (store.holder(C0[0] + 1, C0[1]) === 'self' && store.final(C0[0] + 1, C0[1]) !== null) neighbourRegenerated = 1;
      check('after the neighbour');
    }

    const counts = coordinator.counts(createCoordinatorCounts());
    expect([counts.failed, counts.storeFull], 'failed columns, StoreFull errors').toEqual([0, 0]);
    coordinator.dispose();
    disposeCoordinator = () => {};
    return {
      problems,
      values: {
        sessionStale,
        sessionLightMismatches,
        edits: latest.size,
        refusedEdits,
        checks,
        neighbourRegenerated,
        frames,
        editDropped: counts.editDropped,
        dropped: counts.dropped,
        compareSeconds: Math.round(compareMs) / 1000,
        seconds: Math.round(now() - t0) / 1000,
      },
    };
  } finally {
    disposeCoordinator();
    sim.dispose();
    pool.terminate();
  }
}

metricTest('E5', ['sessionStale', 'sessionLightMismatches'], async () => {
  const m = await measureE5();
  expect.soft(m.problems, `E5's session part (tier ${TIER}): first ${PROBLEMS} problems`).toEqual([]);
  expect.soft(m.values.neighbourRegenerated, 'the neighbour was regenerated').toBe(1);
  return m.values;
}, 600_000, { outName: 'E5.session' });
