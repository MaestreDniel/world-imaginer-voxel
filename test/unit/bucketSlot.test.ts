/**
 * The bucket in the hotbar (SP7e spec §7.7, U9; Review Focus 1): a take that gives 8 eighths turns the acting slot into
 * a full bucket, small fluid drained or endless fluid left whole; a bucket filled in the world empties when poured, the
 * palette's never. One take or pour of a slot at a time, against fake replies and through the tick engine's water.
 */
import { describe, expect, test } from 'vitest';
import { createHotbar } from '../../src/player/hotbar';
import type { Slot } from '../../src/player/interaction';
import { NO_ENTRY } from '../../src/sim/diffStore';
import { editAccepts, gatherPlan } from '../../src/sim/edits';
import { voxelClass } from '../../src/sim/fluidSim';
import { createActionPost, type BlockStep } from '../../src/ui/world/blockHistory';
import { afterPour, afterTake, createBucketPost } from '../../src/ui/world/bucketSlot';
import { createEditLatency } from '../../src/ui/world/editLatency';
import { createEditPath, type EditOutcome } from '../../src/ui/world/editPath';
import type { Edit, EditedMsg } from '../../src/workers/protocol';
import {
  FLUID_FINITE, FLUID_LAVA, FLUID_NONE, FLUID_WATER, fluidType, volumeOf, WATER_SOURCE,
} from '../../src/world/blocks/fluid';
import { AIR, LADDER, STONE } from '../../src/world/blocks/index';
import { createScenarioSim } from '../harness/simScenarios';
import { createSimWorld, gatherReadOf } from '../harness/simWorld';

const EMPTY: Slot = Object.freeze({ tool: 'emptyBucket' as const });
const WATER_ONCE = { fluid: 'water', once: true } as const;

test('afterTake: 8 eighths fill, fewer do not, other slots are left', () => {
  expect(afterTake(EMPTY, FLUID_WATER, 8)).toEqual(WATER_ONCE);
  expect(afterTake(EMPTY, FLUID_LAVA, 8)).toEqual({ fluid: 'lava', once: true });
  expect(afterTake(EMPTY, FLUID_LAVA, 7)).toBeNull();
  expect([afterTake(EMPTY, FLUID_WATER, 7), afterTake(EMPTY, FLUID_NONE, 0), afterTake(EMPTY, FLUID_NONE, 8)]).toEqual([null, null, null]);
  expect(afterTake({ fluid: 'water' }, FLUID_WATER, 8)).toBeNull();
});
test('afterPour: only a bucket filled in the world empties', () => {
  expect(afterPour(WATER_ONCE)).toEqual({ tool: 'emptyBucket' });
  expect(afterPour({ fluid: 'lava', once: true })).toEqual({ tool: 'emptyBucket' });
  expect(afterPour({ fluid: 'lava' })).toBeNull();
  expect([afterPour({ fluid: 'water' }), afterPour(EMPTY), afterPour({ type: 'stone', pinned: {} })]).toEqual([null, null, null]);
});

/** Every reply's continuation run: a macrotask later. */
const settle = (): Promise<void> => new Promise((done) => { setTimeout(done, 0); });

describe('createBucketPost (Review Focus 1)', () => {
  /** Slot 2 holds `slot`; every post waits for `answer`. */
  function rig(slot: Slot) {
    const hotbar = createHotbar(null);
    hotbar.set(2, slot);
    const waiting: Array<(o: EditOutcome) => void> = [];
    let stops = 0;
    const post = createBucketPost({ hotbar, action: () => new Promise((done) => { waiting.push(done); }), stopRepeat: () => { stops++; } });
    const answer = async (o: EditOutcome): Promise<void> => { waiting.shift()!(o); await settle(); };
    return { hotbar, post, answer, posts: () => waiting.length, stops: () => stops };
  }
  const TAKE: Edit = { x: 1, y: 62, z: 1, op: 'set', value: AIR << 8, expect: (AIR << 8) | 16, looseFluid: true, bucket: 'take' };
  const POUR: Edit = { x: 1, y: 63, z: 1, op: 'set', value: (AIR << 8) | 144, expect: AIR << 8, looseFluid: true };
  const BREAK: Edit = { x: 1, y: 61, z: 1, op: 'set', value: AIR << 8, expect: STONE << 8, looseFluid: true };
  const ok = (prev: number, next: number, takenFluid = 0, takenEighths = 0): EditOutcome => ({
    ok: true, prev: Uint32Array.of(prev), next: Uint32Array.of(next), gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0),
    gatheredNext: new Uint32Array(0), takenFluid, takenEighths,
  });

  test('the sea fills the bucket and the repeat stops', async () => {
    const r = rig(EMPTY);
    r.post(TAKE, 5, 2);
    await r.answer({ ok: false, why: 'permanent', takenFluid: FLUID_WATER, takenEighths: 8 });
    expect([r.hotbar.slots[2], r.stops()]).toEqual([WATER_ONCE, 1]);
  });
  test('two presses in one frame: one take, one pour', async () => {
    const r = rig(EMPTY);
    r.post(TAKE, 5, 2);
    r.post(TAKE, 5, 2);
    expect(r.posts()).toBe(1);
    r.post(BREAK, 5, 2);
    expect(r.posts(), 'a break is not dropped').toBe(2);
    await r.answer(ok(1, NO_ENTRY, FLUID_WATER, 8));
    r.post(POUR, 6, 2);
    r.post(POUR, 6, 2);
    expect(r.posts(), 'the break and one pour').toBe(2);
    await r.answer(ok(1, 2));
    await r.answer(ok(NO_ENTRY, (AIR << 8) | 144));
    expect([r.hotbar.slots[2], r.stops()]).toEqual([{ tool: 'emptyBucket' }, 2]);
  });
  test('left as it is: 5 eighths, another refusal, a pour that wrote nothing, a slot changed meanwhile', async () => {
    const few = rig(EMPTY);
    few.post(TAKE, 5, 2);
    await few.answer(ok(1, NO_ENTRY, FLUID_WATER, 5));
    few.post(TAKE, 5, 2);
    await few.answer({ ok: false, why: 'changed' });
    expect([few.hotbar.slots[2], few.stops()]).toEqual([EMPTY, 0]);
    const same = rig(WATER_ONCE);
    same.post(POUR, 5, 2);
    await same.answer(ok(NO_ENTRY, NO_ENTRY));
    expect(same.hotbar.slots[2]).toEqual(WATER_ONCE);
    const moved = rig(EMPTY);
    moved.post(TAKE, 5, 2);
    moved.hotbar.set(2, { type: 'dirt', pinned: {} });
    await moved.answer(ok(1, NO_ENTRY, FLUID_WATER, 8));
    expect(moved.hotbar.slots[2]).toEqual({ type: 'dirt', pinned: {} });
  });
  test('breaking a waterlogged ladder with a full bucket in hand empties nothing', async () => {
    const r = rig(WATER_ONCE);
    const broken: Edit = { x: 1, y: 62, z: 1, op: 'set', value: (AIR << 8) | 144, expect: (LADDER << 8) | 144, looseFluid: true };
    r.post(broken, 5, 2);
    r.post(broken, 5, 2);
    expect(r.posts()).toBe(2);
    await r.answer(ok((LADDER << 8) | 144, (AIR << 8) | 144));
    expect(r.hotbar.slots[2]).toEqual(WATER_ONCE);
  });
  test('a palette bucket posts every press and stays full', async () => {
    const r = rig({ fluid: 'water' });
    r.post(POUR, 5, 2);
    r.post(POUR, 5, 2);
    expect(r.posts()).toBe(2);
    await r.answer(ok(NO_ENTRY, 1));
    expect([r.hotbar.slots[2], r.stops()]).toEqual([{ fluid: 'water' }, 0]);
  });
});

/**
 * The bucket over the tick engine's water (as `seamRig` of `blockHistory.test.ts`): a closed pool of 3 cells in a row
 * (x 1 … 3), each 8/8 of small water, and a dry walled cell at x 6, in rock; the page's own edit path and action post,
 * the reply's two numbers by the rule of `applyEdits` (SP7e spec §7.7).
 */
function poolRig() {
  const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 16, d: 32 }, () => STONE);
  for (const x of [1, 2, 3, 6]) w.setBlock(x, 1, 0, AIR);
  w.generate();
  for (const x of [1, 2, 3]) w.write(x, 1, 0, (AIR << 8) | WATER_SOURCE | FLUID_FINITE);
  const engine = createScenarioSim({ name: 'bucket', world: w, edits: [], seeds: [], meta: { box: [0, 0, 0, 0, 0, 0] } });
  const currentClass = (x: number, y: number, z: number): number => voxelClass(w.value(x, y, z), w.generated(x, y, z), w.classOf, x, y, z);
  const sim = {
    failed: false,
    edits: async (edits: readonly Edit[]): Promise<EditedMsg> => {
      const e = edits[0]!;
      const before = w.value(e.x, e.y, e.z);
      const prev = Uint32Array.of(w.entry(e.x, e.y, e.z));
      const take = e.bucket === 'take';
      const plan = gatherPlan(gatherReadOf(w, currentClass), e.x, e.y, e.z);
      const accepted = editAccepts(e, before, w.generated(e.x, e.y, e.z));
      const n = take && accepted ? plan.written.length : 0;
      const at = (i: number): [number, number, number] => [plan.pos[3 * i]!, plan.pos[3 * i + 1]!, plan.pos[3 * i + 2]!];
      const gatheredPrev = Uint32Array.from({ length: n }, (_, i) => w.entry(...at(i)));
      if (accepted) {
        expect(w.edit(e, { standingClass: w.classOf, currentClass })).toBe(true);
        if (w.value(e.x, e.y, e.z) !== before) engine.edited(e.x, e.y, e.z, before);
        for (let i = 0; i < n; i++) engine.edited(...at(i), plan.before[i]!);
      }
      return {
        type: 'edited', id: 1, prev, next: Uint32Array.of(w.entry(e.x, e.y, e.z)), dirty: new Float64Array(0), entryAdded: new Float64Array(0),
        entryRemoved: new Float64Array(0), refused: accepted ? null : 'changed', relightMs: 0, editMs: 0, limboMax: 0, subBatchMaxMs: 0, pending: 0,
        gathered: plan.pos.slice(0, 3 * n), gatheredPrev, gatheredNext: Uint32Array.from({ length: n }, (_, i) => w.entry(...at(i))),
        takenFluid: take && accepted ? fluidType(before & 0xFF) : FLUID_NONE,
        takenEighths: take && accepted ? Math.max(volumeOf(before & 0xFF), plan.eighths) : 0,
      };
    },
  };
  const coordinator = { editState: () => 0 as const, simPin() {}, simUnpin() {}, markEdited() {} };
  const path = createEditPath({ sim, coordinator, latency: createEditLatency(), now: () => 0, notices: { show() {}, hide() {} } });
  const steps: BlockStep[] = [];
  const hotbar = createHotbar(null);
  hotbar.set(2, EMPTY);
  const post = createBucketPost({ hotbar, action: createActionPost({ post: path.post, record: (s) => { steps.push(s); } }), stopRepeat() {} });
  return {
    w, hotbar, steps,
    take: (x: number): void => post({ x, y: 1, z: 0, op: 'set', value: AIR << 8, expect: w.value(x, 1, 0), looseFluid: true, bucket: 'take' }, 0, 2),
    pour: (x: number): void => post({ x, y: 1, z: 0, op: 'set', value: (AIR << 8) | WATER_SOURCE | FLUID_FINITE, expect: w.value(x, 1, 0), looseFluid: true }, 0, 2),
    /** The pending replies, then the engine at rest. */
    rest: async (): Promise<void> => {
      await settle();
      for (let t = 0; t < 2000 && engine.pendingCount() > 0; t++) engine.tick();
      expect(engine.pendingCount()).toBe(0);
    },
  };
}

test('through the engine\'s water: two takes before the reply lose 8 eighths once, two pours give 8 back once (Review Focus 1)', async () => {
  const r = poolRig();
  expect(r.w.finiteEighths()).toBe(24);
  // Another cell for the second press: the first take alone does not make it a `changed` refusal.
  r.take(1);
  r.take(3);
  await r.rest();
  expect([r.w.finiteEighths(), r.hotbar.slots[2], r.steps.length]).toEqual([16, WATER_ONCE, 1]);
  r.pour(6);
  r.pour(6);
  await r.rest();
  expect([r.w.finiteEighths(), r.hotbar.slots[2], r.steps.length]).toEqual([24, { tool: 'emptyBucket' }, 2]);
  expect(r.w.value(6, 1, 0) & 0xFF, 'the dry cell is full').toBe(WATER_SOURCE | FLUID_FINITE);
});
