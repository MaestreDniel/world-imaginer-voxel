/**
 * An undo in Node, timed (SP7e spec §6.2): a block is pasted over a generated region as the page pastes it, the sim
 * ticks until nothing is pending, then the paste is undone in one `applyEdits` with the sim worker's hooks. The undo is
 * what is timed, and within it the work of waking the fluid around the edits (the one call of `EditHooks.written`). Read
 * by `edit.metric.ts`'s recorded test.
 *
 * The blocks are the Chrome bench's: `benchHouse` (the undo over 9 columns) and `pasteLitBlock` (over 22). Each lies in
 * the first place of the region with no fluid within 8 blocks, or with fluid touching it (`placeOf`).
 *
 * `scheduled` tells the two kinds of place apart, as an edit wakes something only where fluid is near (`src/sim/wake.ts`):
 * a dry place's undo schedules nothing. **Wet** here means a block that lies on the sea, almost its whole floor over water:
 * a block stands on the highest ground under it, and generated water lies in lower ground (none beside such a block
 * within 2 blocks in 67 regions of this size), so only fluid that touches the box from below is found (`WET_MARGIN`).
 * The wet figures are thus near the worst case, not a typical shore's. The undo there must schedule voxels that hold
 * fluid (`wakesFluid`).
 *
 * `UNDO_PROFILE=<directory>` in the environment writes the third undo's CPU profile there: `undo-<columns>.cpuprofile`
 * for the dry place, `undo-<columns>-wet.cpuprofile` for the one beside fluid. The profiler slows the undo it watches.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { Session } from 'node:inspector/promises';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { HEIGHT, MIN_Y } from '../../src/core/constants';
import { colKeyCx, colKeyCz } from '../../src/core/coords';
import { TICK_INDEX_MASK } from '../../src/persist/diffCodec';
import { applyEdits, createEditScratch, type Edit, type EditHooks, type EditScratch } from '../../src/sim/edits';
import { benchHouse } from '../../src/ui/world/bench';
import { pasteLitBlock, type PasteBlock } from '../../src/ui/world/pasteBlocks';
import { hasFluid } from '../../src/world/blocks/fluid';
import { isTimer, storeSimRunOf, type StoreSimOptions, type StoreSimRun } from './simScenarios';

export interface UndoRun {
  /** The undo's edits: the block's cells that are not air. */
  readonly edits: number;
  /** How much `FluidSim.pendingCount` grew over the undo. */
  readonly scheduled: number;
  /** The time inside the `written` hook, called once: what the undo wakes found and scheduled. */
  readonly wakeMs: number;
  readonly relightMs: number;
  readonly editMs: number;
  /** The time around the whole of `applyEdits`. */
  readonly totalMs: number;
  readonly dirtyColumns: number;
}

/**
 * The region: 16 × 16 chunks of seed '42', the default profile, every column inside the simulation distance. `cx0` is the
 * first of −8, 8, 24 … 744 whose region has a place for each of the four cases and no ice (SP8b1 spec §6: the sea of 216,
 * the first with the places, freezes). For 488 … 632 "no" rests on the sea's temperature at sampled points, not on
 * generated regions, so only the word "first" depends on it. The places are the same with SP8b1's steps and without them.
 */
export const UNDO_REGION: StoreSimOptions = {
  seed: '42', profile: 'default', cx0: 744, cz0: -8, w: 16, h: 16, workerDir: 'undoRunRegionWorker', disc: null,
};

/**
 * A block's distance from the region's edge, in voxels: the ticks of a column wait for the 4 columns around it (the
 * classifier's 9 × 9), and an edit wakes voxels one column on. Nearer the edge they would park, and a second undo would
 * find them parked and schedule less.
 */
const EDGE = 5 * 16;
/** The step of `placeOf`'s search, in voxels. */
const PLACE_STEP = 4;
/** No fluid this near a dry place, and some touching the other. */
const DRY_MARGIN = 8;
const WET_MARGIN = 1;
/** The ticks a paste may take to come to rest. */
const REST_TICKS_MAX = 2_000;
/** Paste and undo run this many times; the run with the middle time is given. */
const RUNS = 3;

const now = (): number => performance.now();

/**
 * The min corner of the first place for a w × h × d block, over x0, then z0 ascending: standing on the highest
 * `worldSurface` voxel under it; with `fluidNear` some fluid in the box grown by 1 on every side and none inside, else
 * none within 8. The grown box also takes fluid that only touches an edge or a corner of the box, which an edit there
 * may not wake (`undoRunOf` then throws). Throws when the region has none.
 */
export function placeOf(run: StoreSimRun, w: number, h: number, d: number, fluidNear: boolean): readonly [x0: number, y0: number, z0: number] {
  const { store, cx0, cz0, w: cw, h: ch } = run.view;
  /** Some fluid in the box grown by `margin` on every side. */
  const wet = (x0: number, y0: number, z0: number, margin: number): boolean => {
    const top = Math.min(MIN_Y + HEIGHT, y0 + h + margin);
    for (let y = Math.max(MIN_Y, y0 - margin); y < top; y++) {
      for (let z = z0 - margin; z < z0 + d + margin; z++) {
        for (let x = x0 - margin; x < x0 + w + margin; x++) if (hasFluid(store.fluidAt(x, y, z))) return true;
      }
    }
    return false;
  };
  for (let x0 = 16 * cx0 + EDGE; x0 + w <= 16 * (cx0 + cw) - EDGE; x0 += PLACE_STEP) {
    for (let z0 = 16 * cz0 + EDGE; z0 + d <= 16 * (cz0 + ch) - EDGE; z0 += PLACE_STEP) {
      let highest = MIN_Y;
      for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) highest = Math.max(highest, store.heightAt('worldSurface', x, z)!);
      // `heightAt` is the first layer over the highest voxel: the block stands on it, as the Chrome bench's does.
      const y0 = highest;
      if (y0 + h > MIN_Y + HEIGHT) continue;
      if (fluidNear ? wet(x0, y0, z0, WET_MARGIN) && !wet(x0, y0, z0, 0) : !wet(x0, y0, z0, DRY_MARGIN)) return [x0, y0, z0];
    }
  }
  throw new Error(`placeOf: no place for ${w} × ${h} × ${d} ${fluidNear ? 'beside fluid' : 'away from fluid'} in the region at (${cx0}, ${cz0})`);
}

/** The page's paste of `block` at `at`: a `still`, `tool` set for each cell that is not air, in index order. */
function pasteEdits(run: StoreSimRun, block: PasteBlock, at: readonly [number, number, number]): Edit[] {
  const { store } = run.view;
  const edits: Edit[] = [];
  for (let i = 0; i < block.values.length; i++) {
    const value = block.values[i]!;
    if (value === 0) continue;
    const x = at[0] + (i % block.w);
    const z = at[2] + (Math.floor(i / block.w) % block.d);
    const y = at[1] + Math.floor(i / (block.w * block.d));
    edits.push({ x, y, z, op: 'set', value, expect: (store.blockAt(x, y, z) << 8) | store.fluidAt(x, y, z), still: true, tool: true });
  }
  return edits;
}

/** Pastes `edits`, then ticks until nothing is pending. Throws when a tick waits for a column the region lacks. */
function pasteAndRest(run: StoreSimRun, edits: readonly Edit[]): void {
  run.edit(edits);
  for (let t = 0; run.sim.pendingCount() > 0; t++) {
    if (t === REST_TICKS_MAX) throw new Error(`undoRunOf: ${run.sim.pendingCount()} still pending ${REST_TICKS_MAX} ticks after the paste`);
    run.tick();
  }
  if (run.sim.parkedCount() > 0) throw new Error(`undoRunOf: ${run.sim.parkedCount()} ticks parked after the paste: too near the region's edge`);
}

/** Whether some voxel with a tick holds fluid (a film that waits for its timer has none). */
function wakesFluid(run: StoreSimRun): boolean {
  const { sim, view: { store } } = run;
  for (const key of sim.columnsWithTicks()) {
    const x0 = 16 * colKeyCx(key);
    const z0 = 16 * colKeyCz(key);
    for (const t of sim.ticksOf(colKeyCx(key), colKeyCz(key))) {
      if (isTimer(t)) continue;
      const p = t.packedPos & TICK_INDEX_MASK;
      if (hasFluid(store.fluidAt(x0 + (p & 15), MIN_Y + (p >> 8), z0 + ((p >> 4) & 15)))) return true;
    }
  }
  return false;
}

/**
 * The undo of `pasted`, timed: every cell reverted, last first, marked `tool` as the page's undo of a paste's step is
 * (SP7e spec §6.3), as the sim's worker applies it.
 */
function timedUndo(run: StoreSimRun, scratch: EditScratch, pasted: readonly Edit[]): UndoRun {
  const { sim, perm, diffs, view } = run;
  const edits: Edit[] = [];
  for (let k = pasted.length - 1; k >= 0; k--) {
    const { x, y, z, value } = pasted[k]!;
    edits.push({ x, y, z, op: 'revert', value: 0, expect: value, tool: true });
  }
  const cols = new Set<number>();
  let wakeMs = 0;
  const hooks: EditHooks = {
    written: (b) => {
      const t = now();
      sim.editedBatch(b, cols);
      wakeMs += now() - t;
    },
    standingClass: perm.classOf,
  };
  sim.closeStep();
  const pendingBefore = sim.pendingCount();
  const t0 = now();
  const r = applyEdits(view.store, diffs, scratch, edits, now, hooks);
  const totalMs = now() - t0;
  if (r.refused !== null) throw new Error(`undoRunOf: the undo was refused (${r.refused})`);
  if (cols.size > 0) diffs.markDirty(cols);
  return {
    edits: edits.length, scheduled: sim.pendingCount() - pendingBefore, wakeMs, relightMs: r.relightMs, editMs: r.editMs, totalMs,
    dirtyColumns: r.dirty.length,
  };
}

/** `run` with its CPU profile written to `file`. */
async function profiled<T>(file: string, run: () => T): Promise<T> {
  const session = new Session();
  session.connect();
  try {
    await session.post('Profiler.enable');
    await session.post('Profiler.start');
    const result = run();
    const { profile } = await session.post('Profiler.stop');
    writeFileSync(file, JSON.stringify(profile));
    return result;
  } finally {
    session.disconnect();
  }
}

/**
 * The undo of the case `columns` (9 the house, 22 the largest lit paste: the columns it dirties in the Chrome bench),
 * away from fluid or beside it (the undo then wakes some of it, or this throws): paste and undo three times in one world,
 * the run with the middle `totalMs`.
 */
export async function undoRunOf(o: { readonly columns: 9 | 22; readonly fluidNear: boolean }): Promise<UndoRun> {
  const run = await storeSimRunOf(UNDO_REGION);
  const block = o.columns === 9 ? benchHouse() : pasteLitBlock();
  const at = placeOf(run, block.w, block.h, block.d, o.fluidNear);
  const scratch = createEditScratch();
  const profileDir = process.env.UNDO_PROFILE;
  const runs: UndoRun[] = [];
  for (let n = 1; n <= RUNS; n++) {
    const pasted = pasteEdits(run, block, at);
    pasteAndRest(run, pasted);
    const undo = (): UndoRun => timedUndo(run, scratch, pasted);
    if (n === RUNS && profileDir) {
      mkdirSync(profileDir, { recursive: true });
      runs.push(await profiled(join(profileDir, `undo-${o.columns}${o.fluidNear ? '-wet' : ''}.cpuprofile`), undo));
    } else runs.push(undo());
    if (o.fluidNear && !wakesFluid(run)) throw new Error('undoRunOf: the undo beside fluid scheduled no voxel that holds fluid');
  }
  return runs.sort((a, b) => a.totalMs - b.totalMs)[RUNS >> 1]!;
}
