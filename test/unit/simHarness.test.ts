/**
 * The simulation's test harness itself (SP7f Task 23f): `storeSimRunOf` (`simScenarios.ts`) reads which columns are
 * decorated from its store, as the sim worker's `buildEngine` does.
 */
import { expect, test, vi } from 'vitest';
import { colKey } from '../../src/core/coords';
import { CLASS_MISSING } from '../../src/sim/permanence';
import { assertDecoratedReads, storeSimRunOf } from '../harness/simScenarios';

test('storeSimRunOf reads a column with a proto and no final as missing (SP7f spec §7.2), as the sim worker does', async () => {
  // One column of seed '42' with the rings its generation needs: column (−115, 27) stays a proto. The stream voxel's
  // walk upstream leaves column (−115, 29) for it.
  const run = await storeSimRunOf({
    seed: '42', profile: 'default', cx0: -115, cz0: 29, w: 1, h: 1, workerDir: 'simHarnessWorker', disc: null, threads: 1, cache: false,
  });
  const { store } = run.view;
  const moved = 'the terrain moved (a new GENERATOR_VERSION?): pin another stream whose walk enters a proto-only column';
  expect([store.hasProto(-115, 27), store.hasFinal(-115, 27)], moved).toEqual([true, false]);
  expect(run.perm.classOf(-1828, -50, 464), moved).toBe(CLASS_MISSING);
  expect(run.perm.lacked, moved).toBe(colKey(-115, 27));

  // The guard on the metrics' runs counts what a tick asks for (here a tick that asks for that voxel's class), not a
  // question from outside one.
  expect(run.undecoratedReads()).toBe(0);
  expect(() => assertDecoratedReads(run, 'here')).not.toThrow();
  const tick = run.sim.tick.bind(run.sim);
  vi.spyOn(run.sim, 'tick').mockImplementation((reserve) => {
    run.perm.classOf(-1828, -50, 464);
    return tick(reserve);
  });
  run.tick();
  expect(run.undecoratedReads()).toBe(1);
  expect(() => assertDecoratedReads(run, 'here')).toThrow('here: the ticks asked 1 times for a column not decorated');
  run.perm.classOf(-1828, -50, 464);
  expect(run.undecoratedReads()).toBe(1);
});
