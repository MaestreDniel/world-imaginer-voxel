/**
 * The load harness (SP7f spec §15; `test/harness/loadRun.ts`): a small load reaches its first fill with every column of
 * the four stages' sets done, and its CPU and store readings are there. The figures themselves are `test/tools/loadCost.ts`'.
 * SP7f Review Focus 2: the store reservations below the full one still hold the render distance `reservationRdCap` gives
 * them, with the terrain ring D's 5 × 5 adds, on the profile with the most terrain (amplified) and while the player moves.
 *
 * SP8b1 spec §8: a run takes the T columns that an earlier run here generated (`TERRAIN`; `loadRunWorker.ts`), and the
 * default profile's cases go side by side with the amplified ones, each profile's in turn, so a run finds the columns of
 * those before it and a case's timeout covers its own runs only. The store too small runs the page's own worker, whose T
 * meets the full store.
 */
import { describe, expect, test } from 'vitest';
import { reservationRdCap } from '../../src/engine/renderDistance';
import { stageOffsets } from '../../src/engine/rings';
import { loadRun, type LoadRun } from '../harness/loadRun';
import type { KeptColumns } from '../harness/loadRunWorker';

const MiB = 1 << 20;

/** The T columns of this file's runs: each generated once, but for the one in 16 that is checked. */
const TERRAIN: KeptColumns = new Map();

/** A case that waits for the ones before it in its `describe.concurrent`. */
const IN_TURN = { concurrent: false };

describe.concurrent('the default profile', () => {
  /** The RD 4 run on two workers that stays at the start, which the first two tests read: run once (SP7f §10). */
  let still: Promise<LoadRun> | null = null;
  const stillRun = (): Promise<LoadRun> => (still ??= loadRun({ rd: 4, workers: 2, terrain: TERRAIN }));

  test('loadRun at RD 4 on two workers reaches the first fill: every column of the T, D, L and MESH sets, with its CPU and its store', IN_TURN, async () => {
    const r = await stillRun();
    const o = stageOffsets(4);
    expect(r.columns).toEqual({ T: o.T.length, D: o.D.length, L: o.L.length, MESH: o.MESH.length });
    expect(r.cpuMs).toBeGreaterThan(0);
    expect(r.storeMB).toBeGreaterThan(0);
    expect([r.rd, r.workers, r.storeFull]).toEqual([4, 2, 0]);
  });

  test('with moveColumns the run goes on until the centre moved that many columns east is filled, the columns left behind still held', IN_TURN, async () => {
    const start = await stillRun();
    const moved = await loadRun({ rd: 4, workers: 2, moveColumns: 2, terrain: TERRAIN });
    expect(moved.columns).toEqual(start.columns);
    expect(moved.storeMB).toBeGreaterThan(start.storeMB);
    expect(moved.storeFull).toBe(0);
  });

  test('a store too small for the disc fails the run with the reason', IN_TURN, async () => {
    await expect(loadRun({ rd: 4, workers: 2, reservation: { blockBytes: 8 * MiB, byteBytes: 8 * MiB } })).rejects.toThrow(/STORE_FULL/);
  });
});

describe.concurrent('the amplified profile', () => {
  test.each([
    [8, { blockBytes: 384 * MiB, byteBytes: 256 * MiB }],
    // The smallest reservation the capability rules accept (`CapabilityReport.reservation`).
    [6, { blockBytes: 192 * MiB, byteBytes: 128 * MiB }],
  ] as const)('amplified at RD %i under the reservation that caps it there reaches the first fill, then 8 columns east, with no StoreFull', IN_TURN, async (rd, reservation) => {
    expect(reservationRdCap(reservation)).toBe(rd);
    const r = await loadRun({ rd, workers: 4, profile: 'amplified', reservation, moveColumns: 8, terrain: TERRAIN });
    const o = stageOffsets(rd);
    expect(r.columns).toEqual({ T: o.T.length, D: o.D.length, L: o.L.length, MESH: o.MESH.length });
    expect(r.storeFull).toBe(0);
  });
});
