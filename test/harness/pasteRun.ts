/**
 * The two largest pastes in Node, measured (SP7e spec §14), and a cut in the open sea (§6.4). A paste is 32,768 voxels
 * over a generated region in one `applyEdits` with the sim worker's hooks, as the page's paste writes them (`still`,
 * `tool`). Read by `edit.metric.ts`'s recorded tests, which hold the bounds; `simEdits.test.ts`, `wake.test.ts` and
 * `fluidReturn.test.ts` keep the rules on small worlds.
 *
 * - `dryPasteRun`: `pasteMaxBlock` in the first dry place of the undo's region (`placeOf`).
 * - `sealedPasteRun`: the Chrome bench's own, still water in rock (`BENCH_FLOOD_POSE.paste`), then ticks until nothing is
 *   pending or the bench's wait is over.
 * - `seaCutRun`: a chunk of open sea cut 16 deep, then ticks until nothing is pending: which entries stay.
 */
import { performance } from 'node:perf_hooks';
import { SIM_TPS } from '../../src/core/constants';
import { applyEdits, createEditScratch, type Edit } from '../../src/sim/edits';
import { BENCH_FLOOD_POSE, BENCH_QUIET } from '../../src/ui/world/bench';
import { cutBatch } from '../../src/ui/world/pasteBatch';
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
    standingClass: perm.classOf,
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

/** A cut's figures (`seaCutRun`). */
export interface SeaCutFigures {
  /** The voxels of the 3 × 3 chunks, from the top layer down 16 more, that were no untouched source before the cut. */
  readonly notSea: number;
  readonly edits: number;
  readonly editMs: number;
  /** The ticks run and their evaluations. */
  readonly ticks: number;
  readonly updates: number;
  readonly pending: number;
  readonly parked: number;
  /** The DiffStore's entries over every column at the end. */
  readonly entries: number;
}

/** The ticks a cut may take to come to rest. */
const CUT_TICKS_MAX = 20_000;

/**
 * The page's Cut of chunk (cx, cz) from the sea's top layer `top` down 15 more (seed '42', the default profile), over the
 * 9 × 9 chunks centred on it, then ticks until nothing is pending.
 */
export async function seaCutRun({ cx, cz, top }: { readonly cx: number; readonly cz: number; readonly top: number }): Promise<SeaCutFigures> {
  // Generated each time: a region read from its dump lacks the rings round it, and the wakes past the cut's chunk park.
  const run = await storeSimRunOf({
    seed: '42', profile: 'default', cx0: cx - 4, cz0: cz - 4, w: 9, h: 9, workerDir: 'pasteRunRegionWorker', cache: false, disc: null,
  });
  const { sim, diffs, view: { store } } = run;
  const [x0, z0] = [16 * cx, 16 * cz];
  const SEA = (AIR << 8) | WATER_SOURCE;
  let notSea = 0;
  for (let y = top - 16; y <= top; y++) {
    for (let z = z0 - 16; z < z0 + 32; z++) {
      for (let x = x0 - 16; x < x0 + 32; x++) if (((store.blockAt(x, y, z) << 8) | store.fluidAt(x, y, z)) !== SEA) notSea++;
    }
  }
  const sea = new Uint32Array(16 ** 3).fill(SEA);
  const edits = cutBatch({ x0, y0: top - 15, z0, w: 16, h: 16, d: 16 }, sea, sea);
  if (!Array.isArray(edits)) throw new Error(`seaCutRun: refused, '${edits.why}'`);
  const t = now();
  run.edit(edits);
  const editMs = now() - t;
  let [ticks, updates] = [0, 0];
  while (sim.pendingCount() > 0 && ticks < CUT_TICKS_MAX) {
    updates += run.tick().updates;
    ticks++;
  }
  assertDecoratedReads(run, 'the cut in the open sea');
  return { notSea, edits: edits.length, editMs, ticks, updates, pending: sim.pendingCount(), parked: sim.parkedCount(), entries: diffs.size };
}
