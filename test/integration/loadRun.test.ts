/**
 * The load harness (SP7f spec §15; `test/harness/loadRun.ts`): a small load reaches its first fill with every column of
 * the four stages' sets done, and its CPU and store readings are there. The figures themselves are `test/tools/loadCost.ts`'.
 * SP7f Review Focus 2: the store reservations below the full one still hold the render distance `reservationRdCap` gives
 * them, with the terrain ring D's 5 × 5 adds, on the profile with the most terrain (amplified) and while the player moves.
 */
import { expect, test } from 'vitest';
import { reservationRdCap } from '../../src/engine/renderDistance';
import { stageOffsets } from '../../src/engine/rings';
import { loadRun } from '../harness/loadRun';

test('loadRun at RD 4 on two workers reaches the first fill: every column of the T, D, L and MESH sets, with its CPU and its store', async () => {
  const r = await loadRun({ rd: 4, workers: 2 });
  const o = stageOffsets(4);
  expect(r.columns).toEqual({ T: o.T.length, D: o.D.length, L: o.L.length, MESH: o.MESH.length });
  expect(r.cpuMs).toBeGreaterThan(0);
  expect(r.storeMB).toBeGreaterThan(0);
  expect([r.rd, r.workers, r.storeFull]).toEqual([4, 2, 0]);
});

test('with moveColumns the run goes on until the centre moved that many columns east is filled, the columns left behind still held', async () => {
  const still = await loadRun({ rd: 4, workers: 2 });
  const moved = await loadRun({ rd: 4, workers: 2, moveColumns: 2 });
  expect(moved.columns).toEqual(still.columns);
  expect(moved.storeMB).toBeGreaterThan(still.storeMB);
  expect(moved.storeFull).toBe(0);
});

const MiB = 1 << 20;

test.each([
  [8, { blockBytes: 384 * MiB, byteBytes: 256 * MiB }],
  // The smallest reservation the capability rules accept (`CapabilityReport.reservation`).
  [6, { blockBytes: 192 * MiB, byteBytes: 128 * MiB }],
] as const)('amplified at RD %i under the reservation that caps it there reaches the first fill, then 8 columns east, with no StoreFull', async (rd, reservation) => {
  expect(reservationRdCap(reservation)).toBe(rd);
  const r = await loadRun({ rd, workers: 4, profile: 'amplified', reservation, moveColumns: 8 });
  const o = stageOffsets(rd);
  expect(r.columns).toEqual({ T: o.T.length, D: o.D.length, L: o.L.length, MESH: o.MESH.length });
  expect(r.storeFull).toBe(0);
});

test('a store too small for the disc fails the run with the reason', async () => {
  await expect(loadRun({ rd: 4, workers: 2, reservation: { blockBytes: 8 * MiB, byteBytes: 8 * MiB } })).rejects.toThrow(/STORE_FULL/);
});
