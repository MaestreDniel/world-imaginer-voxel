/**
 * The load harness (SP7f spec §15; `test/harness/loadRun.ts`): a small load reaches its first fill with every column of
 * the four stages' sets done, and its CPU and store readings are there. The figures themselves are `test/tools/loadCost.ts`'.
 */
import { expect, test } from 'vitest';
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
