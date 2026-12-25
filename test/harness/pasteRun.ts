/**
 * The two largest pastes in Node, measured (SP7e spec §14): 32,768 voxels pasted over a generated region in one
 * `applyEdits` with the sim worker's hooks, as the page's paste writes them (`still`, `tool`). Read by `edit.metric.ts`'s
 * recorded tests, which hold the bounds; `simEdits.test.ts` and `wake.test.ts` keep both rules on small worlds.
 *
 * - `dryPasteRun`: `pasteMaxBlock` in the first dry place of the undo's region (`placeOf`).
 * - `sealedPasteRun`: the Chrome bench's own, still water in rock (`BENCH_FLOOD_POSE.paste`), then ticks until nothing is
 *   pending or the bench's wait is over.
 */
import { performance } from 'node:perf_hooks';
import { SIM_TPS } from '../../src/core/constants';
import { applyEdits, createEditScratch, type Edit } from '../../src/sim/edits';
import { CLASS_PERMANENT } from '../../src/sim/permanence';
import { BENCH_FLOOD_POSE, BENCH_QUIET } from '../../src/ui/world/bench';
import { pasteMaxBlock } from '../../src/ui/world/pasteBlocks';
import { AIR } from '../../src/world/blocks/index';
import { FLUID_FINITE, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { assertDecoratedReads, storeSimRunOf, type StoreSimRun } from './simScenarios';
import { placeOf, UNDO_REGION } from './undoRun';

/** A paste's figures. */
export interface PasteFigures {
  readonly edits: number;
  /** How much `FluidSim.pendingCount` grew over the paste. */
  readonly scheduled: number;
  readonly editMs: number;
  readonly relightMs: number;
}

export interface SealedPasteFigures extends PasteFigures {
  /** The ticks run, `held` of them held by a class search, which evaluate nothing. */
  readonly ticks: number;
  readonly held: number;
  readonly updates: number;
  /** Σ the voxels the ticks wrote. */
  readonly changed: number;
  /** What was still queued, and parked, after the last tick. */
  readonly pending: number;
  readonly parked: number;
  readonly tickMsMax: number;
}

const now = (): number => performance.now();

/** Pastes `value(i)` into cell i (x fastest, then z, then y) of the w × h × d box at `at`. Throws when it is refused. */
function pasteInto(run: StoreSimRun, at: readonly [number, number, number], w: number, h: number, d: number, value: (i: number) => number): PasteFigures {
  const { sim, perm, diffs, view: { store } } = run;
  const edits = Array.from({ length: w * h * d }, (_, i): Edit => {
    const x = at[0] + (i % w);
    const y = at[1] + Math.floor(i / (w * d));
    const z = at[2] + (Math.floor(i / w) % d);
    return { x, y, z, op: 'set', value: value(i), expect: (store.blockAt(x, y, z) << 8) | store.fluidAt(x, y, z), still: true, tool: true };
  });
  const cols = new Set<number>();
  const before = sim.pendingCount();
  const r = applyEdits(store, diffs, createEditScratch(), edits, now, {
    written: (b) => { sim.editedBatch(b, cols); },
    permanentSource: (x, y, z) => perm.classOf(x, y, z) === CLASS_PERMANENT,
  });
  if (r.refused !== null) throw new Error(`pasteInto: refused, '${r.refused}'`);
  if (cols.size > 0) diffs.markDirty(cols);
  return { edits: edits.length, scheduled: sim.pendingCount() - before, editMs: r.editMs, relightMs: r.relightMs };
}

export async function dryPasteRun(): Promise<PasteFigures> {
  const run = await storeSimRunOf(UNDO_REGION);
  const block = pasteMaxBlock();
  return pasteInto(run, placeOf(run, block.w, block.h, block.d, false), block.w, block.h, block.d, (i) => block.values[i]!);
}

export async function sealedPasteRun(): Promise<SealedPasteFigures> {
  const [x0, y0, z0, x1, y1, z1] = BENCH_FLOOD_POSE.paste!;
  // The paste's columns and the 4 round them, which their ticks wait for: a region read from its dump holds no more.
  const [cx0, cz0] = [(x0 >> 4) - 4, (z0 >> 4) - 4];
  const [w, h] = [((x1 - 1) >> 4) + 5 - cx0, ((z1 - 1) >> 4) + 5 - cz0];
  const run = await storeSimRunOf({ seed: '42', profile: 'default', cx0, cz0, w, h, workerDir: 'pasteRunRegionWorker', disc: null });
  const paste = pasteInto(run, [x0, y0, z0], x1 - x0, y1 - y0, z1 - z0, () => (AIR << 8) | WATER_SOURCE | FLUID_FINITE);
  let [ticks, held, updates, changed, tickMsMax] = [0, 0, 0, 0, 0];
  while (run.sim.pendingCount() > 0 && ticks < BENCH_QUIET.maxS * SIM_TPS) {
    const t = now();
    const r = run.tick();
    tickMsMax = Math.max(tickMsMax, now() - t);
    ticks++;
    updates += r.updates;
    changed += r.changed;
    if (r.held) held++;
  }
  assertDecoratedReads(run, 'the largest sealed paste');
  return { ...paste, ticks, held, updates, changed, pending: run.sim.pendingCount(), parked: run.sim.parkedCount(), tickMsMax };
}
