/**
 * The block history (SP5a spec §4.5, D13; Review Focus 2): 100 steps, the redo side cleared by a new step, each undo
 * and redo posted through the real edit path to a fake sim that checks every `expect` against its own voxels, the
 * value read now when a side has no entry, a press held while a post is pending, and the refusals' notices. SP5b
 * (spec §3.4 step 6, D6, D32): `snapshot` and `restore` (each side the newest 100), `version`, and a step refused as
 * `'changed'` dropped. SP5c (spec §5, D14): at most 65,536 edits over both sides, the oldest undo steps dropped by
 * `record`; `restore` drops a step over `MAX_STEP_EDITS`, then the oldest undo steps, then `undone[0]`. SP7c (spec §6.5,
 * D7): a `'changed'` refusal where the water moved says so ("Can't undo there: the water has moved"). SP7d (spec §9.3,
 * D23): a gather-take's voxels are recorded in the take's step, and its undo is exact, across columns and a reload.
 * SP7f (Review Focus 4): undo beside a generated front that the edit let run on, over the tick engine. SP7e (spec §6.3):
 * the undo and redo of a tool's step accept moved fluid, over the tick engine, and a click's names lava and rock.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { colKey } from '../../src/core/coords';
import { NO_ENTRY } from '../../src/sim/diffStore';
import { normalizeHistory } from '../../src/persist/saves';
import { MAX_STEP_EDITS } from '../../src/sim/editLimits';
import { editAccepts } from '../../src/sim/edits';
import { CLASS_FINITE, CLASS_PERMANENT } from '../../src/sim/permanence';
import type { Edit, EditedMsg } from '../../src/workers/protocol';
import { FLUID_FINITE, FLUID_WATER, fluidFinite, fluidType, LAVA_SOURCE, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, COBBLESTONE, DIRT, LADDER, OAK_PLANKS, STONE, TORCH } from '../../src/world/blocks/index';
import {
  BLOCK_HISTORY_STEPS, createActionPost, createBlockHistory, LAVA_MOVED_REDO, LAVA_MOVED_UNDO, MAX_HISTORY_EDITS, TURNED_TO_ROCK_REDO,
  TURNED_TO_ROCK_UNDO, WATER_MOVED_REDO, WATER_MOVED_UNDO, type BlockStep,
} from '../../src/ui/world/blockHistory';
import { createEditLatency } from '../../src/ui/world/editLatency';
import { createEditPath } from '../../src/ui/world/editPath';
import { createScenarioSim } from '../harness/simScenarios';
import { createSimWorld, type SimWorld } from '../harness/simWorld';

const val = (state: number): number => (state << 8) >>> 0;
const AIR_V = val(AIR);
const STONE_V = val(STONE);
const DIRT_V = val(DIRT);
const Y = 70;
const set = (x: number, value: number, expectV: number, z = 0): Edit => ({ x, y: Y, z, op: 'set', value, expect: expectV });

/**
 * A fake sim over its own voxels: the generated values (`gen`, air unless set) and the DiffStore's entries. It checks
 * each edit as the sim does (§2.1, `editAccepts`: an earlier edit of the voxel in the batch, else the voxel's value),
 * answers `delayMs` after the post, and keeps entries as §2.4 (a revert, or a set equal to the generated value,
 * removes the entry). In front of it, the real edit path (its gate reads `states`, 0 unless set) and the history,
 * whose `read` is the voxel's value now; the page's action post records each accepted action. With `gatherOf`, a batch
 * of one take (`bucket: 'take'`) also writes the voxels it names (x, y, z and the value after), after the edit and in
 * that order, and answers their entries before and after in `gathered`/`gatheredPrev`/`gatheredNext` (SP7d §9.3, D23).
 */
function rig(delayMs = 0, gatherOf?: (e: Edit) => Array<[number, number, number, number]>) {
  const gen = new Map<string, number>();
  const entries = new Map<string, number>();
  const key = (x: number, y: number, z: number): string => `${x},${y},${z}`;
  const generated = (x: number, y: number, z: number): number => gen.get(key(x, y, z)) ?? AIR_V;
  const value = (x: number, y: number, z: number): number => entries.get(key(x, y, z)) ?? generated(x, y, z);
  const states = new Map<number, 0 | 1 | 2>();
  const posts: Edit[][] = [];
  /** The posts sent while another was still waiting for its reply (none expected). */
  const overlaps: number[] = [];
  let inFlight = 0;
  const answer = (edits: readonly Edit[]): EditedMsg => {
    const n = edits.length;
    const prev = new Uint32Array(n);
    const next = new Uint32Array(n);
    const reply = (refused: EditedMsg['refused'], gathered = new Int32Array(0), gatheredPrev = new Uint32Array(0), gatheredNext = new Uint32Array(0)): EditedMsg => ({
      type: 'edited', id: 1, prev, next, dirty: new Float64Array(0), entryAdded: new Float64Array(0), entryRemoved: new Float64Array(0), refused, relightMs: 0, editMs: 0,
      limboMax: 0, subBatchMaxMs: 0, pending: 0, gathered, gatheredPrev, gatheredNext,
      takenFluid: 0, takenEighths: 0,
    });
    const batch = new Map<string, number>();
    for (const e of edits) {
      const k = key(e.x, e.y, e.z);
      if (!editAccepts(e, batch.get(k) ?? value(e.x, e.y, e.z), generated(e.x, e.y, e.z))) {
        edits.forEach((f, i) => { prev[i] = next[i] = entries.get(key(f.x, f.y, f.z)) ?? NO_ENTRY; });
        return reply('changed');
      }
      batch.set(k, e.op === 'revert' ? generated(e.x, e.y, e.z) : e.value);
    }
    edits.forEach((e, i) => {
      const k = key(e.x, e.y, e.z);
      prev[i] = entries.get(k) ?? NO_ENTRY;
      const v = e.op === 'revert' ? generated(e.x, e.y, e.z) : e.value;
      if (e.op === 'revert' || v === generated(e.x, e.y, e.z)) entries.delete(k);
      else entries.set(k, v);
      next[i] = entries.get(k) ?? NO_ENTRY;
    });
    if (gatherOf === undefined || n !== 1 || edits[0]!.bucket !== 'take') return reply(null);
    const g = gatherOf(edits[0]!);
    const gPrev = new Uint32Array(g.length);
    const gNext = new Uint32Array(g.length);
    g.forEach(([x, y, z, after], i) => {
      const k = key(x, y, z);
      gPrev[i] = entries.get(k) ?? NO_ENTRY;
      if (after === generated(x, y, z)) entries.delete(k);
      else entries.set(k, after);
      gNext[i] = entries.get(k) ?? NO_ENTRY;
    });
    return reply(null, Int32Array.from(g.flatMap(([x, y, z]) => [x, y, z])), gPrev, gNext);
  };
  const sim = {
    failed: false,
    edits: (edits: readonly Edit[]): Promise<EditedMsg> => {
      posts.push([...edits]);
      if (inFlight > 0) overlaps.push(posts.length);
      inFlight++;
      return new Promise<EditedMsg>((resolve) => {
        setTimeout(() => {
          inFlight--;
          resolve(answer(edits));
        }, delayMs);
      });
    },
  };
  const coordinator = {
    editState: (cx: number, cz: number) => states.get(colKey(cx, cz)) ?? 0,
    simPin() {},
    simUnpin() {},
    markEdited() {},
  };
  const path = createEditPath({ sim, coordinator, latency: createEditLatency(), now: () => 0, notices: { show() {}, hide() {} } });
  const shown: Array<[string, number]> = [];
  const history = createBlockHistory({
    post: path.post,
    read: value,
    generated,
    pending: path.pending,
    settled: path.settled,
    notices: { show: (text, ms) => { shown.push([text, ms]); } },
  });
  const act = createActionPost({ post: path.post, record: history.record });
  /** Another history over the same edit path and voxels (the page's after a reload), its generated values as given. */
  const fresh = (gen: (x: number, y: number, z: number) => number = generated) => createBlockHistory({
    post: path.post,
    read: value,
    generated: gen,
    pending: path.pending,
    settled: path.settled,
    notices: { show: (text, ms) => { shown.push([text, ms]); } },
  });
  /** One action posted and answered: `delayMs` of fake time, then its outcome. */
  const action = async (edits: readonly Edit[]) => {
    const p = act(edits);
    await vi.advanceTimersByTimeAsync(delayMs);
    return p;
  };
  /** A press answered: the post, then `delayMs` of fake time. */
  const press = async (k: 'undo' | 'redo'): Promise<void> => {
    history[k]();
    await vi.advanceTimersByTimeAsync(delayMs);
  };
  return { gen, entries, value, states, posts, overlaps, path, history, shown, act, action, press, key, fresh };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('createBlockHistory (SP5a spec §4.5, D13)', () => {
  test('101 steps keep the last 100', async () => {
    const r = rig();
    expect(BLOCK_HISTORY_STEPS).toBe(100);
    for (let x = 0; x <= 100; x++) expect(await r.action([set(x, STONE_V, AIR_V)])).toMatchObject({ ok: true });
    expect(r.history.size).toBe(100);
    for (let i = 0; i < 101; i++) await r.press('undo');
    // 100 reverts, x 100 down to 1; the 101st press finds nothing and posts nothing; x 0 keeps its stone.
    const undos = r.posts.slice(101);
    expect(undos.map((b) => b[0]!.x)).toEqual(Array.from({ length: 100 }, (_, i) => 100 - i));
    expect(undos.every((b) => b[0]!.op === 'revert')).toBe(true);
    expect(r.history.size).toBe(0);
    expect(r.history.redoSize).toBe(100);
    expect(r.value(0, Y, 0)).toBe(STONE_V);
  });

  test('undo then a new step clears redo', async () => {
    const r = rig();
    await r.action([set(1, STONE_V, AIR_V)]);
    await r.action([set(2, STONE_V, AIR_V)]);
    await r.press('undo');
    expect([r.history.size, r.history.redoSize]).toEqual([1, 1]);
    await r.action([set(3, STONE_V, AIR_V)]);
    expect([r.history.size, r.history.redoSize]).toEqual([2, 0]);
    // Nothing to redo: the press posts nothing.
    const n = r.posts.length;
    await r.press('redo');
    expect(r.posts.length).toBe(n);
  });

  test('undo of a place posts `revert` with `expect` the placed value; redo posts `set` with `expect` = the generated value read now', async () => {
    const r = rig();
    await r.action([set(5, STONE_V, AIR_V)]);
    await r.press('undo');
    expect(r.posts[1]).toEqual([{ x: 5, y: Y, z: 0, op: 'revert', value: 0, expect: STONE_V }]);
    // The generated value changes (an Apply): the redo's `expect` is the value read at the press.
    r.gen.set(r.key(5, Y, 0), DIRT_V);
    await r.press('redo');
    expect(r.posts[2]).toEqual([{ x: 5, y: Y, z: 0, op: 'set', value: STONE_V, expect: DIRT_V }]);
    expect(r.value(5, Y, 0)).toBe(STONE_V);
    expect([r.history.size, r.history.redoSize]).toEqual([1, 0]);
  });

  test('place, undo, redo: the redo is accepted', async () => {
    const r = rig();
    await r.action([set(5, STONE_V, AIR_V)]);
    await r.press('undo');
    expect(r.value(5, Y, 0)).toBe(AIR_V);
    expect(r.entries.size).toBe(0);
    await r.press('redo');
    expect(r.value(5, Y, 0)).toBe(STONE_V);
    expect([r.history.size, r.history.redoSize]).toEqual([1, 0]);
    expect(r.shown).toEqual([['Undo · blocks', 1500], ['Redo · blocks', 1500]]);
  });

  test('undo of a step whose after is `NO_ENTRY` is accepted', async () => {
    const r = rig();
    await r.action([set(5, STONE_V, AIR_V)]);
    // The break restores the generated air, which removes the entry: its after is NO_ENTRY.
    await r.action([set(5, AIR_V, STONE_V)]);
    expect(r.entries.size).toBe(0);
    await r.press('undo');
    expect(r.posts[2]).toEqual([{ x: 5, y: Y, z: 0, op: 'set', value: STONE_V, expect: AIR_V }]);
    expect(r.value(5, Y, 0)).toBe(STONE_V);
    expect([r.history.size, r.history.redoSize]).toEqual([1, 1]);
    expect(r.shown).toEqual([['Undo · blocks', 1500]]);
  });

  test('rulings R27: a break restoring the generated value (next NO_ENTRY), then a different value read (the generated value changed): the undo is accepted', async () => {
    const r = rig();
    await r.action([set(5, STONE_V, AIR_V)]);
    await r.action([set(5, AIR_V, STONE_V)]);
    expect(r.entries.size).toBe(0);
    // An Apply changes the voxel's generated value: the posted air is no longer what the voxel holds.
    r.gen.set(r.key(5, Y, 0), DIRT_V);
    expect(r.value(5, Y, 0)).toBe(DIRT_V);
    await r.press('undo');
    expect(r.posts[2]).toEqual([{ x: 5, y: Y, z: 0, op: 'set', value: STONE_V, expect: DIRT_V }]);
    expect(r.value(5, Y, 0)).toBe(STONE_V);
    expect(r.shown).toEqual([['Undo · blocks', 1500]]);
  });

  test('Ctrl+Z during a click\'s pending post undoes that click\'s step after its reply', async () => {
    const r = rig(50);
    await r.action([set(1, STONE_V, AIR_V)]);
    void r.act([set(2, STONE_V, AIR_V)]);
    expect(r.path.pending()).toBe(true);
    r.history.undo();
    // Held: nothing posted until the click's reply.
    expect(r.posts.length).toBe(2);
    await vi.advanceTimersByTimeAsync(50);
    expect(r.posts[2]).toEqual([{ x: 2, y: Y, z: 0, op: 'revert', value: 0, expect: STONE_V }]);
    await vi.advanceTimersByTimeAsync(50);
    expect(r.value(2, Y, 0)).toBe(AIR_V);
    expect(r.value(1, Y, 0)).toBe(STONE_V);
    expect([r.history.size, r.history.redoSize]).toEqual([1, 1]);
    expect(r.overlaps).toEqual([]);
  });

  test('SP5c spec §2.8: a held press keeps `idle()` false until it has run; `drained()` resolves once its reply is recorded, at once when none is held', async () => {
    const r = rig(50);
    expect(r.history.idle()).toBe(true);
    let first = false;
    void r.history.drained().then(() => { first = true; });
    await Promise.resolve();
    await Promise.resolve();
    expect(first).toBe(true);
    await r.action([set(1, STONE_V, AIR_V)]);
    void r.act([set(2, STONE_V, AIR_V)]);
    // A pending click alone is the edit path's, not the history's.
    expect(r.history.idle()).toBe(true);
    r.history.undo();
    r.history.undo();
    expect(r.history.idle()).toBe(false);
    let drained = false;
    void r.history.drained().then(() => { drained = true; });
    // The click's reply: the first undo posted, the second still held.
    await vi.advanceTimersByTimeAsync(50);
    expect(r.posts.length).toBe(3);
    expect([r.history.idle(), drained]).toEqual([false, false]);
    // The first undo's reply: the second posted.
    await vi.advanceTimersByTimeAsync(50);
    expect(r.posts.length).toBe(4);
    expect([r.history.idle(), drained]).toEqual([false, false]);
    // The second undo's reply, recorded: idle and drained.
    await vi.advanceTimersByTimeAsync(50);
    expect([r.history.idle(), drained]).toEqual([true, true]);
    expect([r.history.size, r.history.redoSize]).toEqual([0, 2]);
  });

  test('`unloaded` keeps the step on top (SP5a), as does `regenerating`: each names its cause for 4 s, undo and redo', async () => {
    const r = rig();
    await r.action([set(17, STONE_V, AIR_V)]);
    r.states.set(colKey(1, 0), 1);
    await r.press('undo');
    r.states.set(colKey(1, 0), 2);
    await r.press('undo');
    expect([r.history.size, r.history.redoSize]).toEqual([1, 0]);
    r.states.delete(colKey(1, 0));
    await r.press('undo');
    r.states.set(colKey(1, 0), 1);
    await r.press('redo');
    r.states.set(colKey(1, 0), 2);
    await r.press('redo');
    expect([r.history.size, r.history.redoSize]).toEqual([0, 1]);
    expect(r.shown).toEqual([
      ['Can\'t undo there: not loaded', 4000],
      ['Can\'t undo there: regenerating', 4000],
      ['Undo · blocks', 1500],
      ['Can\'t redo there: not loaded', 4000],
      ['Can\'t redo there: regenerating', 4000],
    ]);
  });

  test('a `\'changed\'` refusal drops the step with its notice; the next press undoes the older step (SP5b D32)', async () => {
    const r = rig();
    await r.action([set(1, STONE_V, AIR_V)]);
    await r.action([set(2, STONE_V, AIR_V)]);
    // Someone else's change at x 2: the sim refuses its undo as `changed`, and the step is dropped.
    r.entries.set(r.key(2, Y, 0), DIRT_V);
    await r.press('undo');
    expect([r.history.size, r.history.redoSize]).toEqual([1, 0]);
    expect(r.value(2, Y, 0)).toBe(DIRT_V);
    await r.press('undo');
    expect(r.posts[3]).toEqual([{ x: 1, y: Y, z: 0, op: 'revert', value: 0, expect: STONE_V }]);
    expect(r.value(1, Y, 0)).toBe(AIR_V);
    expect([r.history.size, r.history.redoSize]).toEqual([0, 1]);
    // The same on the redo side: x 3's stone made dirt, that step undone, then x 3 broken since (its redo expects the
    // stone), so the redo is refused and dropped.
    await r.action([set(3, STONE_V, AIR_V)]);
    await r.action([set(3, DIRT_V, STONE_V)]);
    await r.press('undo');
    expect([r.history.size, r.history.redoSize]).toEqual([1, 1]);
    r.entries.set(r.key(3, Y, 0), AIR_V);
    await r.press('redo');
    expect([r.history.size, r.history.redoSize]).toEqual([1, 0]);
    expect(r.value(3, Y, 0)).toBe(AIR_V);
    expect(r.shown).toEqual([
      ['Can\'t undo there: the blocks changed', 4000],
      ['Undo · blocks', 1500],
      ['Undo · blocks', 1500],
      ['Can\'t redo there: the blocks changed', 4000],
    ]);
  });

  test('`snapshot` then `restore` into a fresh history gives the same sides and the same undo (SP5b spec §3.4 step 6)', async () => {
    const r = rig();
    await r.action([set(1, STONE_V, AIR_V)]);
    await r.action([set(2, STONE_V, AIR_V)]);
    await r.action([set(3, DIRT_V, AIR_V)]);
    await r.press('undo');
    const s = r.history.snapshot();
    expect(s.done.map((st) => st.edits[0]!.x)).toEqual([1, 2]);
    expect(s.undone.map((st) => st.edits[0]!.x)).toEqual([3]);
    // The snapshot is a copy: a later step does not reach it.
    await r.action([set(4, STONE_V, AIR_V)]);
    expect(s.done).toHaveLength(2);
    const h = r.fresh();
    h.restore(s.done, s.undone);
    expect(h.snapshot()).toEqual(s);
    expect([h.size, h.redoSize]).toEqual([2, 1]);
    // Its undo is the original's: x 2's revert, expecting the stone placed.
    const n = r.posts.length;
    h.undo();
    await vi.advanceTimersByTimeAsync(0);
    expect(r.posts.slice(n)).toEqual([[{ x: 2, y: Y, z: 0, op: 'revert', value: 0, expect: STONE_V }]]);
    expect(r.value(2, Y, 0)).toBe(AIR_V);
    expect([h.size, h.redoSize]).toEqual([1, 2]);
  });

  test('`restore` of 120 steps keeps the newest 100', () => {
    const r = rig();
    const steps = (z: number) => Array.from({ length: 120 }, (_, x) => ({ edits: [{ x, y: Y, z, before: NO_ENTRY, after: STONE_V }] }));
    const done = steps(0);
    const undone = steps(1);
    r.history.restore(done, undone);
    expect([r.history.size, r.history.redoSize]).toEqual([100, 100]);
    expect(r.history.snapshot()).toEqual({ done: done.slice(20), undone: undone.slice(20) });
  });

  test('`version` moves on record, undo, redo, drop and restore', async () => {
    const r = rig();
    const seen = [r.history.version];
    const moved = (): void => {
      expect(r.history.version, `after ${seen.length} changes`).not.toBe(seen[seen.length - 1]);
      seen.push(r.history.version);
    };
    await r.action([set(1, STONE_V, AIR_V)]);
    moved();
    await r.action([set(2, STONE_V, AIR_V)]);
    moved();
    await r.press('undo');
    moved();
    await r.press('redo');
    moved();
    // A refusal that keeps the step (`unloaded`) does not move it; one that drops it (`changed`) does.
    r.states.set(colKey(0, 0), 1);
    await r.press('undo');
    expect(r.history.version).toBe(seen[seen.length - 1]);
    r.states.delete(colKey(0, 0));
    r.entries.set(r.key(2, Y, 0), DIRT_V);
    await r.press('undo');
    expect(r.history.size).toBe(1);
    moved();
    r.history.restore([], []);
    moved();
    expect(new Set(seen).size).toBe(seen.length);
  });

  test('Review Focus 2: 12 undos 33 ms apart, step 3\'s column regenerating until the 8th press', async () => {
    const r = rig(50);
    // Steps 1 … 12 in columns (0, 0) … (11, 0); undo takes them from column 11 down.
    for (let c = 0; c < 12; c++) await r.action([set(c * 16 + 3, STONE_V, AIR_V)]);
    const before = r.posts.length;
    const step3 = colKey(9, 0);
    r.states.set(step3, 2);
    const regenerating = (): number => r.shown.filter(([t]) => t === 'Can\'t undo there: regenerating').length;
    for (let press = 1; press <= 12; press++) {
      if (press === 8) {
        // Presses 3-7 each refused, step 3 still on top (steps 1-2 undone, nothing of column 9 posted).
        expect(regenerating()).toBe(5);
        expect([r.history.size, r.history.redoSize]).toEqual([10, 2]);
        expect(r.value(9 * 16 + 3, Y, 0)).toBe(STONE_V);
        expect(r.posts.slice(before).map((b) => b[0]!.x >> 4)).toEqual([11, 10]);
        r.states.delete(step3);
      }
      r.history.undo();
      await vi.advanceTimersByTimeAsync(33);
    }
    await vi.advanceTimersByTimeAsync(1000);
    // The 8th press undoes step 3, the 9th-12th the four below it.
    expect(r.posts.slice(before).map((b) => b[0]!.x >> 4)).toEqual([11, 10, 9, 8, 7, 6, 5]);
    expect(r.posts.slice(before).every((b) => b[0]!.op === 'revert')).toBe(true);
    expect(regenerating()).toBe(5);
    expect(r.shown.filter(([t]) => t === 'Undo · blocks')).toHaveLength(7);
    expect(r.shown.every(([t, ms]) => (t === 'Undo · blocks' ? ms === 1500 : ms === 4000))).toBe(true);
    expect([r.history.size, r.history.redoSize]).toEqual([5, 7]);
    // No press ran before the previous reply: no post while another waited.
    expect(r.overlaps).toEqual([]);
  });
});

describe('undo\'s water notice (SP7c spec §6.5, D7)', () => {
  /** Air holding a user's full block of water (8/8: level 0, finite), and the same voxel after the sim left 3/8. */
  const WATER8_V = AIR_V | 0x90;
  const WATER3_V = AIR_V | 0x95;

  test('an undo refused `changed` where the only difference is a fluid byte (3/8 instead of 8/8) shows \'Can\'t undo there: the water has moved\' for 4 s and drops the step', async () => {
    const r = rig();
    await r.action([set(1, STONE_V, AIR_V)]);
    await r.action([set(2, WATER8_V, AIR_V)]);
    // The sim moved 5/8 of x 2's water away: same block, another fluid byte.
    r.entries.set(r.key(2, Y, 0), WATER3_V);
    await r.press('undo');
    expect(WATER_MOVED_UNDO).toBe('Can\'t undo there: the water has moved');
    expect(r.shown).toEqual([[WATER_MOVED_UNDO, 4000]]);
    expect([r.history.size, r.history.redoSize]).toEqual([1, 0]);
    expect(r.value(2, Y, 0)).toBe(WATER3_V);
    // Dropped: the next press reaches the older step.
    await r.press('undo');
    expect(r.value(1, Y, 0)).toBe(AIR_V);
    expect([r.history.size, r.history.redoSize]).toEqual([0, 1]);
  });

  test('a redo likewise shows \'Can\'t redo there: the water has moved\'', async () => {
    const r = rig();
    await r.action([set(1, WATER8_V, AIR_V)]);
    await r.action([set(1, STONE_V, WATER8_V)]);
    // The stone's undo gives the water back; the sim then moves it, so the redo (expecting the 8/8) is refused.
    await r.press('undo');
    expect(r.value(1, Y, 0)).toBe(WATER8_V);
    r.entries.set(r.key(1, Y, 0), WATER3_V);
    await r.press('redo');
    expect(WATER_MOVED_REDO).toBe('Can\'t redo there: the water has moved');
    expect(r.shown).toEqual([['Undo · blocks', 1500], [WATER_MOVED_REDO, 4000]]);
    expect([r.history.size, r.history.redoSize]).toEqual([1, 0]);
    expect(r.value(1, Y, 0)).toBe(WATER3_V);
  });

  test('water now in a voxel the step left dry (`expect` air with fluid 0, read air with 0x93) shows the water notice', async () => {
    const r = rig();
    r.gen.set(r.key(1, Y, 0), STONE_V);
    r.gen.set(r.key(2, Y, 0), STONE_V);
    // One step breaks x 1 and x 2 (each now air with fluid 0, an entry).
    await r.action([set(1, AIR_V, STONE_V), set(2, AIR_V, STONE_V)]);
    // Water ran into x 1; x 2 was filled with dirt since, a block difference, so only the water rule names the notice.
    r.entries.set(r.key(1, Y, 0), AIR_V | 0x93);
    r.entries.set(r.key(2, Y, 0), DIRT_V);
    await r.press('undo');
    expect(r.shown).toEqual([[WATER_MOVED_UNDO, 4000]]);
    expect([r.history.size, r.history.redoSize]).toEqual([0, 0]);
  });

  test('a block difference keeps \'Can\'t undo there: the blocks changed\'', async () => {
    const r = rig();
    // One step: water at x 1, stone at x 2. Since, the sim moved x 1's water (fluid only) and x 2 became dirt.
    await r.action([set(1, WATER8_V, AIR_V), set(2, STONE_V, AIR_V)]);
    r.entries.set(r.key(1, Y, 0), WATER3_V);
    r.entries.set(r.key(2, Y, 0), DIRT_V);
    await r.press('undo');
    expect(r.shown).toEqual([['Can\'t undo there: the blocks changed', 4000]]);
    expect([r.history.size, r.history.redoSize]).toEqual([0, 0]);
  });

  test('a voxel edited twice in the step is re-read against its first edit\'s `expect` only (the one the sim checks against the world)', async () => {
    const r = rig();
    // One step: water at x 2, then x 1 made stone and the stone made dirt. Its undo posts x 1's set (expect the dirt),
    // x 1's revert (expect the stone, the batch's earlier value) and x 2's revert (expect the 8/8).
    await r.action([set(2, WATER8_V, AIR_V), set(1, STONE_V, AIR_V), set(1, DIRT_V, STONE_V)]);
    r.entries.set(r.key(2, Y, 0), WATER3_V);
    await r.press('undo');
    expect(r.posts[1]!.map((e) => e.expect)).toEqual([DIRT_V, STONE_V, WATER8_V]);
    // x 1 still holds its dirt: only x 2 differs, in its fluid byte.
    expect(r.shown).toEqual([[WATER_MOVED_UNDO, 4000]]);
  });

  test('a refusal where the re-read differs nowhere keeps today\'s text', async () => {
    // A fake post refusing `changed` while every voxel still reads what the step expects (it changed back since).
    const shown: Array<[string, number]> = [];
    const posted: Edit[][] = [];
    const h = createBlockHistory({
      post: (edits) => { posted.push([...edits]); return Promise.resolve({ ok: false, why: 'changed' }); },
      read: () => WATER8_V,
      generated: () => -1,
      pending: () => false,
      settled: () => Promise.resolve(),
      notices: { show: (text, ms) => { shown.push([text, ms]); } },
    });
    h.record({ edits: [{ x: 1, y: Y, z: 0, before: NO_ENTRY, after: WATER8_V }] });
    h.undo();
    await h.drained();
    expect(posted).toEqual([[{ x: 1, y: Y, z: 0, op: 'revert', value: 0, expect: WATER8_V }]]);
    expect(shown).toEqual([['Can\'t undo there: the blocks changed', 4000]]);
    expect([h.size, h.redoSize]).toEqual([0, 0]);
  });
});

/**
 * The history over the tick engine's fluid: `sim.edits` is the world's own edit rule and the engine's `edited`, a batch
 * checked whole (`editAccepts`; no batch here names a voxel twice) before its first write, as the sim's `validate` does.
 */
function tickRig(w: SimWorld) {
  const engine = createScenarioSim({ name: 'history', world: w, edits: [], seeds: [], meta: { box: [0, 0, 0, 0, 0, 0] } });
  const posts: Edit[][] = [];
  const sim = {
    failed: false,
    edits: async (edits: readonly Edit[]): Promise<EditedMsg> => {
      posts.push([...edits]);
      const prev = Uint32Array.from(edits, (e) => w.entry(e.x, e.y, e.z));
      const refused: EditedMsg['refused'] = edits.every((e) => editAccepts(e, w.value(e.x, e.y, e.z), w.generated(e.x, e.y, e.z))) ? null : 'changed';
      if (refused === null) {
        for (const e of edits) {
          const before = w.value(e.x, e.y, e.z);
          expect(w.edit(e, { standingClass: () => CLASS_PERMANENT })).toBe(true);
          if (w.value(e.x, e.y, e.z) !== before) engine.edited(e.x, e.y, e.z, before);
        }
      }
      const none = { gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0), takenFluid: 0, takenEighths: 0 };
      return {
        type: 'edited', id: 1, prev, next: Uint32Array.from(edits, (e) => w.entry(e.x, e.y, e.z)), dirty: new Float64Array(0), entryAdded: new Float64Array(0),
        entryRemoved: new Float64Array(0), refused, relightMs: 0, editMs: 0, limboMax: 0, subBatchMaxMs: 0, pending: 0, ...none,
      };
    },
  };
  const coordinator = { editState: () => 0 as const, simPin() {}, simUnpin() {}, markEdited() {} };
  const path = createEditPath({ sim, coordinator, latency: createEditLatency(), now: () => 0, notices: { show() {}, hide() {} } });
  const shown: Array<[string, number]> = [];
  const history = createBlockHistory({
    post: path.post, read: w.value.bind(w), generated: w.generated.bind(w), pending: path.pending, settled: path.settled,
    notices: { show: (text, ms) => { shown.push([text, ms]); } },
  });
  const rest = (): void => {
    for (let t = 0; t < 2000 && engine.pendingCount() > 0; t++) engine.tick();
    expect(engine.pendingCount()).toBe(0);
  };
  return {
    w, posts, shown, history,
    /** The page's action post: a click's, or a tool's with its kind, recorded. */
    act: createActionPost({ post: path.post, record: history.record }),
    /** An undo or a redo, answered. */
    press: async (k: 'undo' | 'redo'): Promise<void> => {
      history[k]();
      await history.drained();
    },
    /** A full block of small water put into the dry air of `c`, by no edit of the page, and its ticks run out. */
    pour: (...c: [number, number, number]): void => {
      const before = w.value(...c);
      expect(before).toBe(AIR_V);
      w.write(...c, AIR_V | WATER_SOURCE | FLUID_FINITE);
      engine.edited(...c, before);
      rest();
    },
    ticks: (n: number): void => {
      for (let t = 0; t < n; t++) engine.tick();
    },
    rest,
  };
}

/**
 * The history over the tick engine's water (SP7f, Review Focus 4): a corridor x 0 … 8 at y 1, z 0 in rock with a permanent
 * source at x 0, its flow generated as far as x 3 only, as at a seam; stone over x 3, with air above it, and at
 * (3, 1, 1).
 */
function seamRig() {
  const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 16, d: 32 }, () => STONE);
  for (let x = 1; x <= 8; x++) w.setBlock(x, 1, 0, AIR);
  w.setBlock(3, 3, 0, AIR).setFluid(0, 1, 0, WATER_SOURCE);
  w.generate();
  for (let x = 4; x <= 7; x++) w.setFluid(x, 1, 0, 0);
  return {
    ...tickRig(w),
    /** The corridor's fluid bytes, x 1 … 8. */
    corridor: (): number[] => [1, 2, 3, 4, 5, 6, 7, 8].map((x) => w.value(x, 1, 0) & 0xFF),
  };
}

describe('undo beside a generated front that ran on (SP7f spec §7.4, Review Focus 4)', () => {
  const dug = (x: number, y: number, z: number): Edit => ({ x, y, z, op: 'set', value: AIR_V, expect: STONE_V, looseFluid: true });

  test('a block beside a seam is broken and the water runs on to its end; the undo puts the block back and that water stays', async () => {
    const r = seamRig();
    expect(r.corridor(), 'the seam').toEqual([17, 18, 19, 0, 0, 0, 0, 0]);
    expect((await r.act([dug(3, 2, 0)])).ok).toBe(true);
    r.rest();
    expect(r.corridor()).toEqual([17, 18, 19, 20, 21, 22, 23, 0]);
    expect(r.w.value(3, 2, 0), 'the broken block\'s place is dry').toBe(AIR_V);
    r.history.undo();
    await r.history.drained();
    r.rest();
    expect([r.w.value(3, 2, 0), r.w.entry(3, 2, 0)], 'the block is back').toEqual([STONE_V, NO_ENTRY]);
    expect(r.corridor(), 'the water that ran on').toEqual([17, 18, 19, 20, 21, 22, 23, 0]);
    expect([r.shown, r.history.size, r.history.redoSize]).toEqual([[['Undo · blocks', 1500]], 0, 1]);
  });

  test('the water has come into the broken block\'s own place: the undo is refused with its notice', async () => {
    const r = seamRig();
    expect((await r.act([dug(3, 1, 1)])).ok).toBe(true);
    r.rest();
    expect(r.w.value(3, 1, 1)).toBe((AIR << 8) | 20);
    expect(r.corridor()).toEqual([17, 18, 19, 20, 21, 22, 23, 0]);
    r.history.undo();
    await r.history.drained();
    expect(r.shown).toEqual([['Can\'t undo there: the water has moved', 4000]]);
    expect(r.w.value(3, 1, 1), 'nothing written').toBe((AIR << 8) | 20);
  });
});

describe('the history\'s caps (SP5c spec §5, D14)', () => {
  /** A step of `n` edits (one shared edit object; the history reads only `edits.length` and the step's identity). */
  const stepOf = (n: number): BlockStep => ({ edits: new Array(n).fill({ x: 0, y: Y, z: 0, before: NO_ENTRY, after: STONE_V }) });
  const sizes = (steps: readonly BlockStep[]): number[] => steps.map((s) => s.edits.length);
  const total = (h: { snapshot(): { done: BlockStep[]; undone: BlockStep[] } }): number => {
    const s = h.snapshot();
    return [...s.done, ...s.undone].reduce((n, st) => n + st.edits.length, 0);
  };

  test('`MAX_HISTORY_EDITS` is 65,536', () => {
    expect(MAX_HISTORY_EDITS).toBe(65_536);
  });

  test('two 32,768-edit steps then a 1-edit step: the older 32,768 step is dropped (D14: two maximum operations fill it)', () => {
    const r = rig();
    const [a, b, c] = [stepOf(32_768), stepOf(32_768), stepOf(1)];
    r.history.record(a);
    r.history.record(b);
    expect(r.history.snapshot().done).toEqual([a, b]);
    expect(total(r.history)).toBe(65_536);
    r.history.record(c);
    const done = r.history.snapshot().done;
    expect(done).toHaveLength(2);
    expect(done[0]).toBe(b);
    expect(done[1]).toBe(c);
    expect(total(r.history)).toBe(32_769);
  });

  test('a 32,768 step then a 1-edit step: both kept (32,769)', () => {
    const r = rig();
    r.history.record(stepOf(32_768));
    r.history.record(stepOf(1));
    expect(sizes(r.history.snapshot().done)).toEqual([32_768, 1]);
    expect(total(r.history)).toBe(32_769);
  });

  test('a 32,768 step after 50 one-edit steps keeps all 51 (32,818)', () => {
    const r = rig();
    for (let i = 0; i < 50; i++) r.history.record(stepOf(1));
    r.history.record(stepOf(32_768));
    expect(r.history.size).toBe(51);
    expect(total(r.history)).toBe(32_818);
  });

  test('three 30,000 steps: the first dropped', () => {
    const r = rig();
    const steps = [stepOf(30_000), stepOf(30_000), stepOf(30_000)];
    for (const s of steps) r.history.record(s);
    const done = r.history.snapshot().done;
    expect(done).toHaveLength(2);
    expect(done[0]).toBe(steps[1]);
    expect(done[1]).toBe(steps[2]);
    expect(total(r.history)).toBe(60_000);
  });

  test('the 100-step bound kept for 1-edit steps', () => {
    const r = rig();
    const steps = Array.from({ length: 101 }, () => stepOf(1));
    for (const s of steps) r.history.record(s);
    const done = r.history.snapshot().done;
    expect(done).toHaveLength(100);
    expect(done[0]).toBe(steps[1]);
    expect(done[99]).toBe(steps[100]);
  });

  test('recording clears the redo side, so only undo steps are counted and dropped', () => {
    const r = rig();
    r.history.restore([stepOf(30_000)], [stepOf(30_000)]);
    expect(total(r.history)).toBe(60_000);
    const s = stepOf(30_000);
    r.history.record(s);
    expect(r.history.redoSize).toBe(0);
    expect(sizes(r.history.snapshot().done)).toEqual([30_000, 30_000]);
    expect(r.history.snapshot().done[1]).toBe(s);
  });

  test('`restore` drops a 32,769-edit step; with undo steps 30,000 × 2 and a 30,000 redo step drops the oldest undo step (60,000 left); with a 10,000 undo step and redo steps 30,000, 30,000, 10,000 (`undone[0]` first) drops the undo step, then `undone[0]` (40,000 left)', () => {
    const r = rig();
    // A step over `MAX_STEP_EDITS` is dropped, on either side; the others are kept.
    expect(MAX_STEP_EDITS).toBe(32_768);
    const one = stepOf(1);
    const two = stepOf(2);
    r.history.restore([stepOf(32_769), one], [stepOf(32_769), two]);
    expect(r.history.snapshot()).toEqual({ done: [one], undone: [two] });
    // 90,000 in all: the oldest undo step goes.
    const d1 = [stepOf(30_000), stepOf(30_000)];
    const u1 = [stepOf(30_000)];
    r.history.restore(d1, u1);
    let s = r.history.snapshot();
    expect(s.done).toHaveLength(1);
    expect(s.done[0]).toBe(d1[1]);
    expect(s.undone).toHaveLength(1);
    expect(s.undone[0]).toBe(u1[0]);
    expect(total(r.history)).toBe(60_000);
    // 80,000 in all: the undo step (70,000 left), then the redo step furthest from the present, `undone[0]`.
    const d2 = [stepOf(10_000)];
    const u2 = [stepOf(30_000), stepOf(30_000), stepOf(10_000)];
    r.history.restore(d2, u2);
    s = r.history.snapshot();
    expect(s.done).toEqual([]);
    expect(s.undone).toHaveLength(2);
    expect(s.undone[0]).toBe(u2[1]);
    expect(s.undone[1]).toBe(u2[2]);
    expect(total(r.history)).toBe(40_000);
  });
});

describe('createActionPost (the page\'s recording post, SP5a spec §4.5; rulings R27)', () => {
  test('an accepted action records one step of the reply\'s entries before (`prev`) and after (`next`); a refused one records nothing', async () => {
    const steps: unknown[] = [];
    const replies = [
      {
        ok: true as const, prev: new Uint32Array([NO_ENTRY, STONE_V]), next: new Uint32Array([STONE_V, NO_ENTRY]),
        gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0),
        takenFluid: 0, takenEighths: 0,
      },
      { ok: false as const, why: 'changed' as const },
    ];
    const post = createActionPost({ post: () => Promise.resolve(replies.shift()!), record: (s) => { steps.push(s); } });
    expect(await post([set(1, STONE_V, AIR_V), set(2, AIR_V, STONE_V)])).toMatchObject({ ok: true });
    expect(await post([set(1, DIRT_V, STONE_V)])).toEqual({ ok: false, why: 'changed' });
    expect(steps).toEqual([{
      edits: [{ x: 1, y: Y, z: 0, before: NO_ENTRY, after: STONE_V }, { x: 2, y: Y, z: 0, before: STONE_V, after: NO_ENTRY }],
    }]);
  });

  test('a click\'s time reaches the edit path\'s post (its latency sample starts there, spec §4.6; final review UI-3)', async () => {
    const starts: Array<number | undefined> = [];
    const post = createActionPost({
      post: (_e, tClick) => { starts.push(tClick); return Promise.resolve({ ok: false as const, why: 'changed' as const }); },
      record: () => {},
    });
    await post([set(1, STONE_V, AIR_V)], 42.5);
    await post([set(1, STONE_V, AIR_V)]);
    expect(starts).toEqual([42.5, undefined]);
  });

  test('the tool given as the third argument is the step\'s mark, which `snapshot` and `restore` keep; without it the step has no key `tool` (SP7e §6.3)', async () => {
    const r = rig();
    const marked = r.act([set(1, STONE_V, AIR_V)], undefined, 'paste');
    await vi.advanceTimersByTimeAsync(0);
    expect(await marked).toMatchObject({ ok: true });
    await r.action([set(2, STONE_V, AIR_V)]);
    const paste = { edits: [{ x: 1, y: Y, z: 0, before: NO_ENTRY, after: STONE_V }], tool: 'paste' };
    const click = { edits: [{ x: 2, y: Y, z: 0, before: NO_ENTRY, after: STONE_V }] };
    const s = r.history.snapshot();
    expect(s).toStrictEqual({ done: [paste, click], undone: [] });
    expect(Object.keys(s.done[1]!)).toEqual(['edits']);
    const again = r.fresh();
    again.restore(s.done, s.done);
    expect(again.snapshot()).toStrictEqual({ done: [paste, click], undone: [paste, click] });
    // An undone step keeps its mark on the redo side.
    await r.press('undo');
    await r.press('undo');
    expect(r.history.snapshot()).toStrictEqual({ done: [], undone: [click, paste] });
  });

  test('a step leaves out the edits that changed nothing, a tool\'s (SP7e spec §6.4) and a click\'s alike', async () => {
    const steps: BlockStep[] = [];
    const [a, b, c, x] = [NO_ENTRY, STONE_V, DIRT_V, AIR_V];
    const post = createActionPost({
      post: () => Promise.resolve({
        ok: true as const, prev: Uint32Array.of(a, b, c), next: Uint32Array.of(a, x, c),
        gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0),
        takenFluid: 0, takenEighths: 0,
      }),
      record: (s) => { steps.push(s); },
    });
    const three = [set(1, AIR_V, AIR_V), set(2, AIR_V, STONE_V), set(3, DIRT_V, DIRT_V)];
    expect(await post(three, undefined, 'cut')).toMatchObject({ ok: true });
    expect(await post(three)).toMatchObject({ ok: true });
    const second = { x: 2, y: Y, z: 0, before: b, after: x };
    expect(steps).toStrictEqual([{ edits: [second], tool: 'cut' }, { edits: [second] }]);
  });

  test('a tool\'s action that changed nothing is answered `ok` and is no step: both sides and `version` stay, and the next undo takes the step before (SP7e, Review Focus 2)', async () => {
    const r = rig();
    await r.action([set(1, STONE_V, AIR_V)]);
    await r.action([set(2, STONE_V, AIR_V)]);
    await r.press('undo');
    const state = () => [r.history.size, r.history.redoSize, r.history.version];
    const before = state();
    expect(before.slice(0, 2)).toEqual([1, 1]);
    const cut = r.act([set(5, AIR_V, AIR_V), set(6, AIR_V, AIR_V)], undefined, 'cut');
    await vi.advanceTimersByTimeAsync(0);
    expect(await cut).toMatchObject({ ok: true });
    expect(state()).toEqual(before);
    await r.press('undo');
    expect([r.value(1, Y, 0), r.history.size, r.history.redoSize]).toEqual([AIR_V, 0, 2]);
  });

  test('a pour that met its own fluid, which ran in while the click was on its way, is no step: both sides and `version` stay', async () => {
    const r = rig();
    const WATER_V = AIR_V | 0x90;
    await r.action([set(1, STONE_V, AIR_V)]);
    await r.action([set(2, STONE_V, AIR_V)]);
    await r.press('undo');
    const state = () => [r.history.size, r.history.redoSize, r.history.version];
    const before = state();
    expect(before.slice(0, 2)).toEqual([1, 1]);
    // The page saw air; the sim's tick filled the voxel before the click arrived, and a click ignores the fluid it finds.
    r.entries.set(r.key(5, Y, 0), WATER_V);
    expect(await r.action([{ ...set(5, WATER_V, AIR_V), looseFluid: true }])).toMatchObject({ ok: true });
    expect(state()).toEqual(before);
    await r.press('undo');
    expect([r.value(1, Y, 0), r.value(5, Y, 0), r.history.size, r.history.redoSize]).toEqual([AIR_V, WATER_V, 0, 2]);
  });
});

describe('the gather-take in the history (SP7d spec §9.3, D5, D23)', () => {
  /** Air holding a user's finite water: 1/8, 2/8, 3/8, 5/8 (level 8 − n, bit 7 on). */
  const F1 = AIR_V | 0x97;
  const F2 = AIR_V | 0x96;
  const F3 = AIR_V | 0x95;
  const F5 = AIR_V | 0x93;
  /** The empty bucket's edit at (x, Y, z) holding `v` (`emptyBucketAt`'s shape). */
  const take = (x: number, z: number, v: number): Edit => ({ x, y: Y, z, op: 'set', value: (v >>> 8) << 8, expect: v, looseFluid: true, bucket: 'take' });
  /** Water a player left at rest: each voxel an entry over generated air. */
  const pour = (r: ReturnType<typeof rig>, water: Array<[number, number, number]>): void => {
    for (const [x, z, v] of water) r.entries.set(r.key(x, Y, z), v);
  };
  /** A take at (0, Y, 0) holding 2/8 gathers (−1, Y, 0)'s 3/8 whole, then 3 of (1, Y, 0)'s 5/8, leaving it 2/8: 8 eighths in all. */
  const POOL: Array<[number, number, number]> = [[0, 0, F2], [-1, 0, F3], [1, 0, F5]];
  const poolGather = (e: Edit): Array<[number, number, number, number]> =>
    e.x === 0 && e.z === 0 ? [[-1, Y, 0, AIR_V], [1, Y, 0, F2]] : [];

  test('an accepted take with gathered voxels records one step: the aimed edit, then each gathered voxel with its entries before and after, in take order (SP7d D23)', async () => {
    const steps: BlockStep[] = [];
    const post = createActionPost({
      post: () => Promise.resolve({
        ok: true as const, prev: Uint32Array.of(F2), next: Uint32Array.of(NO_ENTRY),
        gathered: Int32Array.of(-1, Y, 0, 1, Y, 0), gatheredPrev: Uint32Array.of(F1, F1), gatheredNext: Uint32Array.of(NO_ENTRY, NO_ENTRY),
        takenFluid: 0, takenEighths: 0,
      }),
      record: (st) => { steps.push(st); },
    });
    expect(await post([take(0, 0, F2)])).toMatchObject({ ok: true });
    expect(steps).toEqual([{
      edits: [
        { x: 0, y: Y, z: 0, before: F2, after: NO_ENTRY },
        { x: -1, y: Y, z: 0, before: F1, after: NO_ENTRY },
        { x: 1, y: Y, z: 0, before: F1, after: NO_ENTRY },
      ],
    }]);
  });

  test('undo of a gather-take restores every voxel exactly', async () => {
    const r = rig(0, poolGather);
    pour(r, POOL);
    expect(await r.action([take(0, 0, F2)])).toMatchObject({ ok: true });
    // The take left only (1, Y, 0)'s 2/8.
    expect([r.value(0, Y, 0), r.value(-1, Y, 0), r.value(1, Y, 0)]).toEqual([AIR_V, AIR_V, F2]);
    expect(r.history.snapshot().done).toEqual([{
      edits: [
        { x: 0, y: Y, z: 0, before: F2, after: NO_ENTRY },
        { x: -1, y: Y, z: 0, before: F3, after: NO_ENTRY },
        { x: 1, y: Y, z: 0, before: F5, after: F2 },
      ],
    }]);
    await r.press('undo');
    expect(r.shown).toEqual([['Undo · blocks', 1500]]);
    for (const [x, z, v] of POOL) expect(r.value(x, Y, z), `${x},${z}`).toBe(v);
    expect([r.history.size, r.history.redoSize]).toEqual([0, 1]);
  });

  test('undo of a gather-take after a gathered voxel\'s water moved refuses with WATER_MOVED_UNDO and drops the step', async () => {
    const r = rig(0, poolGather);
    pour(r, POOL);
    await r.action([take(0, 0, F2)]);
    // The sim moved 1/8 out of (1, Y, 0) meanwhile: its entry differs in its fluid byte only (1/8 instead of 2/8).
    r.entries.set(r.key(1, Y, 0), F1);
    await r.press('undo');
    expect(r.shown).toEqual([[WATER_MOVED_UNDO, 4000]]);
    expect(r.history.size).toBe(0);
    expect(r.history.redoSize).toBe(0);
    // Nothing was written: the take's result stands.
    expect([r.value(0, Y, 0), r.value(-1, Y, 0), r.value(1, Y, 0)]).toEqual([AIR_V, AIR_V, F1]);
  });

  test('water that came into a voxel the take left dry (gathered whole, or the aimed one) refuses the undo with WATER_MOVED_UNDO before anything is posted, live and after a reload (SP7d D5)', async () => {
    for (const reload of [false, true]) {
      for (const into of [-1, 0]) {
        const label = `reload ${reload}, into ${into}`;
        // POOL, and (−2, Y, 0)'s 2/8 beyond the take's 8 eighths, left untouched.
        const r = rig(0, poolGather);
        pour(r, [...POOL, [-2, 0, F2]]);
        await r.action([set(5, STONE_V, AIR_V)]);
        await r.action([take(0, 0, F2)]);
        let h = r.history;
        if (reload) {
          const read = normalizeHistory(JSON.parse(JSON.stringify({ worldId: 'w', ...r.history.snapshot() })), 'w', null);
          h = r.fresh();
          h.restore(read.history.done, read.history.undone);
        }
        // The sim shared 1/8 of (−2, Y, 0)'s 2/8 into the dry voxel beside it (lead 2): (−1), or (0) through (−1).
        r.entries.set(r.key(-2, Y, 0), F1);
        r.entries.set(r.key(into, Y, 0), F1);
        const before = [-2, -1, 0, 1].map((x) => r.value(x, Y, 0));
        const n = r.posts.length;
        h.undo();
        await vi.advanceTimersByTimeAsync(0);
        expect(r.shown, label).toEqual([[WATER_MOVED_UNDO, 4000]]);
        expect(r.posts.length, `${label}: nothing posted`).toBe(n);
        expect([-2, -1, 0, 1].map((x) => r.value(x, Y, 0)), `${label}: the water that came in stays`).toEqual(before);
        expect([h.size, h.redoSize], label).toEqual([1, 0]);
        // Dropped: the next press reaches the older step.
        h.undo();
        await vi.advanceTimersByTimeAsync(0);
        expect(r.value(5, Y, 0), label).toBe(AIR_V);
        expect([h.size, h.redoSize], label).toEqual([0, 1]);
      }
    }
  });

  test('a ladder broken in generated water (its break writes the generated water back, so `after` is NO_ENTRY) undoes exactly: the water there now is not water that moved in (SP7d D5; review N-1)', async () => {
    for (const reload of [false, true]) {
      const label = `reload ${reload}`;
      const r = rig();
      // Generated sea water (a still source) at (3, Y, 0); a ladder placed into it keeps its byte (an entry).
      const SEA_V = AIR_V | WATER_SOURCE;
      const LADDER_V = val(LADDER) | WATER_SOURCE;
      r.gen.set(r.key(3, Y, 0), SEA_V);
      await r.action([set(3, LADDER_V, SEA_V)]);
      // The break keeps a hold block's fluid byte: it writes exactly the generated value, so the entry goes.
      await r.action([set(3, SEA_V, LADDER_V)]);
      let h = r.history;
      expect(h.snapshot().done.at(-1), label).toEqual({ edits: [{ x: 3, y: Y, z: 0, before: LADDER_V, after: NO_ENTRY }] });
      if (reload) {
        const read = normalizeHistory(JSON.parse(JSON.stringify({ worldId: 'w', ...r.history.snapshot() })), 'w', null);
        h = r.fresh();
        h.restore(read.history.done, read.history.undone);
      }
      const n = r.posts.length;
      h.undo();
      await vi.advanceTimersByTimeAsync(0);
      expect(r.shown, label).toEqual([['Undo · blocks', 1500]]);
      expect(r.posts.length, `${label}: posted`).toBe(n + 1);
      expect(r.value(3, Y, 0), label).toBe(LADDER_V);
      expect([h.size, h.redoSize], label).toEqual([1, 1]);
    }
  });

  test('Review Focus 1 (the page): undo of a gather-take whose gathered voxels lie in the neighbouring column posts both columns\' voxels in reverse order and restores them exactly', async () => {
    // (15, Y, 3) in column (0, 0) holds 2/8; (16, Y, 3) in column (1, 0) 3/8, taken whole; (17, Y, 3) 5/8, 3 taken.
    const water: Array<[number, number, number]> = [[15, 3, F2], [16, 3, F3], [17, 3, F5]];
    const r = rig(0, (e) => (e.x === 15 && e.z === 3 ? [[16, Y, 3, AIR_V], [17, Y, 3, F2]] : []));
    pour(r, water);
    expect(await r.action([take(15, 3, F2)])).toMatchObject({ ok: true });
    expect([r.value(15, Y, 3), r.value(16, Y, 3), r.value(17, Y, 3)]).toEqual([AIR_V, AIR_V, F2]);
    const n = r.posts.length;
    await r.press('undo');
    expect(r.posts.slice(n).map((b) => b.map((e) => e.x))).toEqual([[17, 16, 15]]);
    expect(r.posts[n]).toEqual([
      { x: 17, y: Y, z: 3, op: 'set', value: F5, expect: F2 },
      { x: 16, y: Y, z: 3, op: 'set', value: F3, expect: AIR_V },
      { x: 15, y: Y, z: 3, op: 'set', value: F2, expect: AIR_V },
    ]);
    for (const [x, z, v] of water) expect(r.value(x, Y, z), `${x},${z}`).toBe(v);
    expect(r.shown).toEqual([['Undo · blocks', 1500]]);
  });

  test('Review Focus 2: a gather-take\'s step survives save and reopen (normalizeHistory): undo after reload restores each voxel exactly, or refuses with WATER_MOVED_UNDO when one moved', async () => {
    for (const moved of [false, true]) {
      const r = rig(0, poolGather);
      pour(r, POOL);
      await r.action([set(5, STONE_V, AIR_V)]);
      await r.action([take(0, 0, F2)]);
      // Saved (the autosave's `history` record, as JSON), then read back at the open.
      const read = normalizeHistory(JSON.parse(JSON.stringify({ worldId: 'w', ...r.history.snapshot() })), 'w', null);
      expect([read.reset, read.dropped]).toEqual([false, 0]);
      const h = r.fresh();
      h.restore(read.history.done, read.history.undone);
      expect(h.snapshot()).toEqual(r.history.snapshot());
      expect(h.snapshot().done.at(-1)!.edits).toHaveLength(1 + 2);
      if (moved) r.entries.set(r.key(1, Y, 0), F1);
      h.undo();
      await vi.advanceTimersByTimeAsync(0);
      if (!moved) {
        for (const [x, z, v] of POOL) expect(r.value(x, Y, z), `${x},${z}`).toBe(v);
        expect(r.shown).toEqual([['Undo · blocks', 1500]]);
        expect([h.size, h.redoSize]).toEqual([1, 1]);
      } else {
        expect(r.shown).toEqual([[WATER_MOVED_UNDO, 4000]]);
        expect([h.size, h.redoSize]).toEqual([1, 0]);
        expect(r.value(1, Y, 0)).toBe(F1);
      }
    }
  });
});

describe('the undo and redo of a tool\'s step (SP7e spec §6.3)', () => {
  const BLOCKS_UNDO = 'Can\'t undo there: the blocks changed';
  const BLOCKS_REDO = 'Can\'t redo there: the blocks changed';
  const PLANKS_V = val(OAK_PLANKS);
  const TORCH_V = val(TORCH);
  const SOURCE_V = AIR_V | WATER_SOURCE;
  type Cell = readonly [number, number, number];
  const cellsOf = (x0: number, y0: number, z0: number, w: number, h: number, d: number): Cell[] => {
    const out: Cell[] = [];
    for (let y = y0; y < y0 + h; y++) for (let z = z0; z < z0 + d; z++) for (let x = x0; x < x0 + w; x++) out.push([x, y, z]);
    return out;
  };
  /** A tool's edits: each cell set to `value`, expecting what it holds now, as `pasteBatch.ts` makes them. */
  const toolEdits = (w: SimWorld, cells: readonly Cell[], value: (c: Cell) => number): Edit[] =>
    cells.map((c) => ({ x: c[0], y: c[1], z: c[2], op: 'set', value: value(c), expect: w.value(...c), still: true, tool: true }));
  const valuesOf = (w: SimWorld, cells: readonly Cell[]): number[] => cells.map((c) => w.value(...c));
  const BOX = { x0: -16, y0: -8, z0: -16, w: 32, h: 16, d: 32 };
  const ALL = cellsOf(BOX.x0, BOX.y0, BOX.z0, BOX.w, BOX.h, BOX.d);
  /** Every cell of the world but `cells`. */
  const others = (w: SimWorld, cells: readonly Cell[]): number[] => {
    const own = new Set(cells.map((c) => c.join()));
    return valuesOf(w, ALL.filter((c) => !own.has(c.join())));
  };
  const flat = (): SimWorld => createSimWorld(BOX, (y) => (y <= 0 ? STONE : AIR));
  /** The plane x −3 … 3, z −3 … 3 at y 0, open at x 4 … 6 down to a floor at y −5; rock around both. */
  const edged = (): SimWorld => {
    const w = createSimWorld(BOX, () => STONE);
    for (const c of cellsOf(-3, 1, -3, 10, 3, 7)) w.setBlock(...c, AIR);
    for (const c of cellsOf(4, -4, -3, 3, 5, 7)) w.setBlock(...c, AIR);
    return w;
  };

  test('pasted water on a slope runs: after 400 ticks some of it is below the edge, and none is lost (SP7e spec §6.1)', async () => {
    const w = edged();
    const r = tickRig(w);
    const slab = cellsOf(-1, 1, -1, 3, 1, 3);
    expect((await r.act(toolEdits(w, slab, () => SOURCE_V), undefined, 'paste')).ok).toBe(true);
    expect(slab.every((c) => fluidFinite(w.value(...c) & 0xFF)), 'a pasted spring is small water').toBe(true);
    r.ticks(400);
    const below = cellsOf(4, -4, -3, 3, 4, 7);
    expect(valuesOf(w, below).some((v) => fluidType(v & 0xFF) === FLUID_WATER), 'water below the edge').toBe(true);
    expect(w.finiteEighths()).toBe(8 * slab.length);
  });

  test('1: a slab of water pasted on a plane with an edge runs off; the undo empties its 9 cells and leaves the water that ran', async () => {
    const w = edged();
    const r = tickRig(w);
    const slab = cellsOf(-1, 1, -1, 3, 1, 3);
    expect((await r.act(toolEdits(w, slab, () => SOURCE_V), undefined, 'paste')).ok).toBe(true);
    expect(valuesOf(w, slab)).toEqual(slab.map(() => SOURCE_V | FLUID_FINITE));
    r.rest();
    expect(valuesOf(w, slab), 'the water ran').not.toEqual(slab.map(() => SOURCE_V | FLUID_FINITE));
    const pit = cellsOf(4, -4, -3, 3, 4, 7);
    expect(valuesOf(w, pit).some((v) => fluidType(v & 0xFF) === FLUID_WATER), 'water off the edge').toBe(true);
    const ran = others(w, slab);
    await r.press('undo');
    expect(r.shown).toEqual([['Undo · blocks', 1500]]);
    expect(valuesOf(w, slab)).toEqual(slab.map(() => AIR_V));
    expect(others(w, slab), 'the water that ran').toEqual(ran);
  });

  test('2: a box cut from a lake of sources, which flows in; the undo gives the 18 cells their old bytes', async () => {
    const w = createSimWorld(BOX, () => STONE);
    for (const c of cellsOf(-5, -2, -5, 10, 3, 10)) w.setFluid(...c, WATER_SOURCE);
    for (const c of cellsOf(-5, 1, -5, 10, 3, 10)) w.setBlock(...c, AIR);
    w.classOf = () => CLASS_FINITE;
    const r = tickRig(w);
    const box = cellsOf(-1, -1, -1, 3, 2, 3);
    const old = valuesOf(w, box);
    expect(old).toEqual(box.map(() => SOURCE_V));
    expect((await r.act(toolEdits(w, box, () => AIR_V), undefined, 'cut')).ok).toBe(true);
    expect(valuesOf(w, box)).toEqual(box.map(() => AIR_V));
    r.rest();
    expect(valuesOf(w, box).some((v) => fluidType(v & 0xFF) === FLUID_WATER), 'the lake flowed in').toBe(true);
    const lake = others(w, box);
    await r.press('undo');
    expect(r.shown).toEqual([['Undo · blocks', 1500]]);
    expect(valuesOf(w, box)).toEqual(old);
    expect(others(w, box)).toEqual(lake);
  });

  /** A 3 × 3 × 3 hut of planks at (−1 … 1, 1 … 3, −1 … 1) on the plane, a torch in the middle of its floor, air over it. */
  const HUT = cellsOf(-1, 1, -1, 3, 3, 3);
  const inHut = ([x, y, z]: Cell): number => (x !== 0 || z !== 0 || y === 3 ? PLANKS_V : y === 1 ? TORCH_V : AIR_V);
  const hutRig = async () => {
    const r = tickRig(flat());
    const built = HUT.filter((c) => inHut(c) !== AIR_V);
    expect((await r.act(toolEdits(r.w, built, inHut), undefined, 'paste')).ok).toBe(true);
    expect(valuesOf(r.w, HUT)).toEqual(HUT.map(inHut));
    return r;
  };

  test('3: a hut whose torch the water took: the undo is accepted, and the redo brings the hut back with its torch', async () => {
    const r = await hutRig();
    // Water in the air over the torch falls and takes it out (SP7e spec §6.5).
    r.pour(0, 2, 0);
    expect(valuesOf(r.w, [[0, 1, 0], [0, 2, 0]])).toEqual([AIR_V | WATER_SOURCE | FLUID_FINITE, AIR_V]);
    await r.press('undo');
    expect(valuesOf(r.w, HUT)).toEqual(HUT.map(() => AIR_V));
    // A stream into cells that the undo left as generated: the redo accepts it too.
    r.pour(-2, 1, 0);
    expect(fluidType(r.w.value(-1, 1, 0) & 0xFF), 'water where a wall stood').toBe(FLUID_WATER);
    await r.press('redo');
    expect(valuesOf(r.w, HUT)).toEqual(HUT.map(inHut));
    expect(r.shown).toEqual([['Undo · blocks', 1500], ['Redo · blocks', 1500]]);
    expect([r.history.size, r.history.redoSize]).toEqual([1, 0]);
    expect(r.posts.map((b) => b.every((e) => e.tool === true)), 'every batch marked').toEqual([true, true, true]);
    expect(r.posts.slice(1).flat().some((e) => 'still' in e), 'an undo and a redo wake the fluid').toBe(false);
  });

  test('4: a wall block changed by hand, that step no longer in the history: the undo is refused, nothing is written and the step is dropped', async () => {
    const r = await hutRig();
    const [hut] = r.history.snapshot().done;
    const click = { x: 1, y: 2, z: 0, op: 'set', looseFluid: true } as const;
    expect((await r.act([{ ...click, value: AIR_V, expect: PLANKS_V }])).ok).toBe(true);
    expect((await r.act([{ ...click, value: STONE_V, expect: AIR_V }])).ok).toBe(true);
    r.history.restore([hut!], []);
    const before = valuesOf(r.w, ALL);
    await r.press('undo');
    expect(r.shown).toEqual([[BLOCKS_UNDO, 4000]]);
    expect(valuesOf(r.w, ALL)).toEqual(before);
    expect([r.history.size, r.history.redoSize]).toEqual([0, 0]);
  });

  test('a cut above ground whose cells left no entry: planks put by hand in one of them refuse the undo, and the redo of a paste over such cells', async () => {
    const r = tickRig(flat());
    const cells = cellsOf(0, 1, 0, 2, 1, 2);
    for (const c of cells) r.w.write(...c, DIRT_V);
    expect((await r.act(toolEdits(r.w, cells, () => AIR_V), undefined, 'cut')).ok).toBe(true);
    expect(r.history.snapshot().done[0]!.edits.map((e) => e.after)).toEqual(cells.map(() => NO_ENTRY));
    r.w.write(1, 1, 1, PLANKS_V);
    await r.press('undo');
    expect(r.posts.at(-1)!.map((e) => [e.expect, e.generatedExpect])).toEqual(cells.map(() => [0, true]));
    expect(valuesOf(r.w, cells)).toEqual([AIR_V, AIR_V, AIR_V, PLANKS_V]);
    r.w.write(1, 1, 1, AIR_V);

    expect((await r.act(toolEdits(r.w, cells, () => DIRT_V), undefined, 'paste')).ok).toBe(true);
    await r.press('undo');
    r.w.write(0, 1, 1, PLANKS_V);
    await r.press('redo');
    expect(valuesOf(r.w, cells)).toEqual([AIR_V, AIR_V, PLANKS_V, AIR_V]);
    expect(r.shown).toEqual([[BLOCKS_UNDO, 4000], ['Undo · blocks', 1500], [BLOCKS_REDO, 4000]]);
    expect([r.history.size, r.history.redoSize]).toEqual([0, 0]);
  });

  test('a refused tool\'s step says "the blocks changed" where water or lava came too', async () => {
    for (const fluid of [packFluid(FLUID_WATER, 3), LAVA_SOURCE]) {
      const r = await hutRig();
      // A wall taken by hand and the fluid in its place: a click's step would name the fluid.
      r.w.write(1, 1, 0, AIR_V | fluid);
      await r.press('undo');
      expect(r.shown).toEqual([[BLOCKS_UNDO, 4000]]);
      expect(r.history.size).toBe(0);
    }
  });
});

describe('a click\'s step names what came: lava, or rock (SP7e spec §6.3)', () => {
  const COBBLE_V = val(COBBLESTONE);
  const PLANKS_V = val(OAK_PLANKS);
  const LAVA_V = AIR_V | LAVA_SOURCE;
  /** A bucket's water in air: `AIR << 8 | 144`. */
  const POURED_V = AIR_V | 144;
  const BLOCKS_UNDO = 'Can\'t undo there: the blocks changed';
  const BLOCKS_REDO = 'Can\'t redo there: the blocks changed';
  const now = (r: ReturnType<typeof rig>, v: number): void => { r.entries.set(r.key(1, Y, 0), v); };

  test('the wording', () => {
    expect([LAVA_MOVED_UNDO, LAVA_MOVED_REDO, TURNED_TO_ROCK_UNDO, TURNED_TO_ROCK_REDO]).toEqual([
      'Can\'t undo there: the lava has moved', 'Can\'t redo there: the lava has moved',
      'Can\'t undo there: it turned to rock', 'Can\'t redo there: it turned to rock',
    ]);
  });

  test('a click\'s cell that now holds lava: `LAVA_MOVED_UNDO`; the redo the same', async () => {
    const r = rig();
    r.gen.set(r.key(1, Y, 0), STONE_V);
    await r.action([set(1, AIR_V, STONE_V)]);
    now(r, LAVA_V);
    await r.press('undo');
    // A block placed in the dug cell, undone; then the lava comes.
    now(r, AIR_V);
    await r.action([set(1, PLANKS_V, AIR_V)]);
    await r.press('undo');
    now(r, LAVA_V);
    await r.press('redo');
    expect(r.shown).toEqual([[LAVA_MOVED_UNDO, 4000], ['Undo · blocks', 1500], [LAVA_MOVED_REDO, 4000]]);
    expect(r.value(1, Y, 0)).toBe(LAVA_V);
    expect([r.history.size, r.history.redoSize]).toEqual([0, 0]);
  });

  test('lava that came back into a cell its take left as generated refuses the undo before anything is posted; so for a pour\'s redo', async () => {
    const r = rig();
    now(r, LAVA_V);
    await r.action([set(1, AIR_V, LAVA_V)]);
    expect(r.history.snapshot().done[0]!.edits[0]).toMatchObject({ before: LAVA_V, after: NO_ENTRY });
    now(r, LAVA_V);
    await r.press('undo');
    expect(r.posts).toHaveLength(1);
    r.entries.clear();
    await r.action([set(1, LAVA_V, AIR_V)]);
    await r.press('undo');
    now(r, LAVA_V);
    await r.press('redo');
    expect(r.posts).toHaveLength(3);
    expect(r.shown).toEqual([[LAVA_MOVED_UNDO, 4000], ['Undo · blocks', 1500], [LAVA_MOVED_REDO, 4000]]);
  });

  test('(a) a pour whose water turned to cobblestone: `TURNED_TO_ROCK_UNDO`; undone, then cobblestone there: `TURNED_TO_ROCK_REDO`, nothing posted', async () => {
    for (const press of ['undo', 'redo'] as const) {
      const r = rig();
      await r.action([set(1, POURED_V, AIR_V)]);
      if (press === 'redo') await r.press('undo');
      now(r, COBBLE_V);
      const n = r.posts.length;
      await r.press(press);
      expect(r.shown.at(-1)).toEqual([press === 'undo' ? TURNED_TO_ROCK_UNDO : TURNED_TO_ROCK_REDO, 4000]);
      expect(r.posts.length - n).toBe(press === 'undo' ? 1 : 0);
      expect(r.value(1, Y, 0)).toBe(COBBLE_V);
      expect([r.history.size, r.history.redoSize]).toEqual([0, 0]);
    }
  });

  test('(b) a take of poured water, its cell now cobblestone: `TURNED_TO_ROCK_UNDO`, nothing posted; undone, then cobblestone there: `TURNED_TO_ROCK_REDO`', async () => {
    for (const press of ['undo', 'redo'] as const) {
      const r = rig();
      now(r, POURED_V);
      await r.action([set(1, AIR_V, POURED_V)]);
      expect(r.history.snapshot().done[0]!.edits[0]).toMatchObject({ before: POURED_V, after: NO_ENTRY });
      if (press === 'redo') await r.press('undo');
      now(r, COBBLE_V);
      const n = r.posts.length;
      await r.press(press);
      expect(r.shown.at(-1)).toEqual([press === 'undo' ? TURNED_TO_ROCK_UNDO : TURNED_TO_ROCK_REDO, 4000]);
      expect(r.posts.length - n).toBe(press === 'undo' ? 0 : 1);
      expect(r.value(1, Y, 0)).toBe(COBBLE_V);
    }
  });

  test('(b) with cobblestone the generated block, or the generated value not known: no rock notice', async () => {
    const r = rig();
    r.gen.set(r.key(1, Y, 0), COBBLE_V);
    now(r, POURED_V);
    await r.action([set(1, COBBLE_V, POURED_V)]);
    expect(r.history.snapshot().done[0]!.edits[0]).toMatchObject({ before: POURED_V, after: NO_ENTRY });
    await r.press('undo');
    expect(r.shown).toEqual([['Undo · blocks', 1500]]);
    expect(r.value(1, Y, 0)).toBe(POURED_V);

    const u = rig();
    const h = u.fresh(() => -1);
    h.record({ edits: [{ x: 1, y: Y, z: 0, before: POURED_V, after: NO_ENTRY }] });
    now(u, COBBLE_V);
    h.undo();
    await vi.advanceTimersByTimeAsync(0);
    expect(u.shown).toEqual([['Undo · blocks', 1500]]);
  });

  test('(c) a broken generated block, its cell now cobblestone: the blocks changed', async () => {
    const r = rig();
    r.gen.set(r.key(1, Y, 0), DIRT_V);
    await r.action([set(1, AIR_V, DIRT_V)]);
    now(r, COBBLE_V);
    await r.press('undo');
    expect(r.shown).toEqual([[BLOCKS_UNDO, 4000]]);
  });

  test('(d) a block placed in a dug cell, undone, then cobblestone there: the redo says the blocks changed', async () => {
    const r = rig();
    r.gen.set(r.key(1, Y, 0), STONE_V);
    now(r, AIR_V);
    await r.action([set(1, PLANKS_V, AIR_V)]);
    expect(r.history.snapshot().done[0]!.edits[0]).toMatchObject({ before: AIR_V, after: PLANKS_V });
    await r.press('undo');
    now(r, COBBLE_V);
    await r.press('redo');
    expect(r.shown).toEqual([['Undo · blocks', 1500], [BLOCKS_REDO, 4000]]);
  });

  test('water that came into a cell a pour\'s undo left dry refuses the redo before anything is posted', async () => {
    const r = rig();
    await r.action([set(1, POURED_V, AIR_V)]);
    await r.press('undo');
    now(r, AIR_V | 0x95);
    await r.press('redo');
    expect(r.posts).toHaveLength(2);
    expect(r.shown).toEqual([['Undo · blocks', 1500], [WATER_MOVED_REDO, 4000]]);
    expect(r.value(1, Y, 0)).toBe(AIR_V | 0x95);
  });

  test('a take that left part of an untouched lake\'s water, undone: the generated water there is not water that came, so the redo is accepted', async () => {
    const r = rig();
    const LAKE_V = AIR_V | WATER_SOURCE;
    r.gen.set(r.key(1, Y, 0), LAKE_V);
    await r.action([set(1, AIR_V | 0x95, LAKE_V)]);
    expect(r.history.snapshot().done[0]!.edits[0]).toMatchObject({ before: NO_ENTRY, after: AIR_V | 0x95 });
    await r.press('undo');
    expect(r.value(1, Y, 0)).toBe(LAKE_V);
    await r.press('redo');
    expect(r.shown).toEqual([['Undo · blocks', 1500], ['Redo · blocks', 1500]]);
    expect(r.value(1, Y, 0)).toBe(AIR_V | 0x95);
  });

  test('the lake\'s water there with bit 7 set, as the sim writes what it touched, is still not water that came: the redo is posted', async () => {
    const r = rig();
    const LAKE_V = AIR_V | WATER_SOURCE;
    r.gen.set(r.key(1, Y, 0), LAKE_V);
    await r.action([set(1, AIR_V | 0x95, LAKE_V)]);
    await r.press('undo');
    now(r, LAKE_V | FLUID_FINITE);
    await r.press('redo');
    expect(r.posts).toHaveLength(3);
    expect(r.posts[2]).toEqual([{ x: 1, y: Y, z: 0, op: 'set', value: AIR_V | 0x95, expect: LAKE_V | FLUID_FINITE }]);
    expect(r.shown).toEqual([['Undo · blocks', 1500], ['Redo · blocks', 1500]]);
    expect(r.value(1, Y, 0)).toBe(AIR_V | 0x95);
  });
});
