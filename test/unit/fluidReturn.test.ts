/**
 * When an emptied voxel's generated fluid comes back in the edit (SP7e spec §6.4, `fluidReturn.ts`): `fluidReturns` over
 * maps of voxels, `springOwnVoxel`, a block put on a spring and broken, cut or moved away, the spec's glass room on the
 * sea floor, a small lake moved, a box cut in a small sea and one in a lava pool, by `SimWorld.edit` and the tick engine.
 * The rule over the store is `simEdits.test.ts`'.
 */
import { describe, expect, test } from 'vitest';
import { NO_ENTRY } from '../../src/sim/diffStore';
import { editedValue, returnRules, type Edit } from '../../src/sim/edits';
import { fluidReturns, RETURN_OWN, RETURN_TOUCH, springOwnVoxel, type EmptiedCells, type GeneratedRead, type ReturnRead } from '../../src/sim/fluidReturn';
import type { FluidSim } from '../../src/sim/fluidSim';
import { CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT } from '../../src/sim/permanence';
import { cutBatch, moveBatch, type Box, type Refusal } from '../../src/ui/world/pasteBatch';
import { FLUID_FINITE, FLUID_LAVA, FLUID_WATER, LAVA_SOURCE, packFluid, volumeOf, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, GLASS, STONE, TORCH } from '../../src/world/blocks/index';
import { cutBoxOf, lavaPool, voxels } from '../harness/lavaScenarios';
import { applyScenarioEdit, createScenarioSim } from '../harness/simScenarios';
import { createSimWorld, type SimWorld } from '../harness/simWorld';
import { testRng } from '../harness/stats';

type Pos = readonly [x: number, y: number, z: number];

const DRY = AIR << 8;
const ROCK = STONE << 8;
const WATER = (AIR << 8) | WATER_SOURCE;
const LAVA = (AIR << 8) | LAVA_SOURCE;
const FLOW = (AIR << 8) | packFluid(FLUID_WATER, 1);
const BOTH = RETURN_OWN | RETURN_TOUCH;

const keyOf = (x: number, y: number, z: number): string => `${x},${y},${z}`;

/** A `ReturnRead` over maps: rock where nothing is generated; what is there now is the generated value unless `now` says. */
class FakeWorld implements ReturnRead {
  readonly gen = new Map<string, number>();
  readonly now = new Map<string, number>();
  readonly classes = new Map<string, number>();
  readonly springs = new Set<string>();
  generated(x: number, y: number, z: number): number { return this.gen.get(keyOf(x, y, z)) ?? ROCK; }
  value(x: number, y: number, z: number): number { return this.now.get(keyOf(x, y, z)) ?? this.generated(x, y, z); }
  ownSpring(x: number, y: number, z: number): boolean { return this.springs.has(keyOf(x, y, z)); }
  standingClass(x: number, y: number, z: number): number { return this.classes.get(keyOf(x, y, z)) ?? CLASS_MISSING; }

  /** `fluidReturns` over the cells, emptied in `now` and asked by `rules` (one for all, or one each). */
  ask(cells: readonly Pos[], rules: number | readonly number[]): Uint8Array | 'regenerating' {
    for (const p of cells) this.now.set(keyOf(...p), DRY);
    const axis = (a: 0 | 1 | 2): Int32Array => Int32Array.from(cells, (p) => p[a]);
    const batch: EmptiedCells = {
      n: cells.length, x: axis(0), y: axis(1), z: axis(2), rules: Uint8Array.from(cells, (_, i) => (typeof rules === 'number' ? rules : rules[i]!)),
    };
    return fluidReturns(batch, this);
  }

  /** `ask`'s answer as positions → came back. */
  returns(cells: readonly Pos[], rules: number | readonly number[]): Map<string, number> {
    const back = this.ask(cells, rules);
    if (back === 'regenerating') throw new Error('regenerating');
    expect(back).toHaveLength(cells.length);
    return new Map(cells.map((p, i) => [keyOf(...p), back[i]!]));
  }
}

/** A click over `w` that puts the block `state` at a voxel, or that breaks the block there. */
const place = (state: number) => (w: SimWorld, [x, y, z]: Pos): Edit => ({ x, y, z, op: 'set', value: state << 8, expect: w.value(x, y, z), looseFluid: true });
const breakIt = place(AIR);

/** The values `read` answers over `b`, in a `copy` reply's order. */
function valuesIn(b: Box, read: (x: number, y: number, z: number) => number): Uint32Array {
  const out = new Uint32Array(b.w * b.h * b.d);
  let i = 0;
  for (let y = b.y0; y < b.y0 + b.h; y++) for (let z = b.z0; z < b.z0 + b.d; z++) for (let x = b.x0; x < b.x0 + b.w; x++) out[i++] = read(x, y, z);
  return out;
}
const boxOf = (x0: number, y0: number, z0: number, w: number, h: number, d: number): Box => ({ x0, y0, z0, w, h, d });
const accepted = (r: Edit[] | Refusal): Edit[] => {
  if (!Array.isArray(r)) throw new Error(`refused: ${r.why}`);
  return r;
};
/** The page's Cut of `b`, and its Move of `b` to `at`, over what `w` holds now. */
const cutOf = (w: SimWorld, b: Box): Edit[] => accepted(cutBatch(b, valuesIn(b, w.value.bind(w)), valuesIn(b, w.generated.bind(w))));
const moveOf = (w: SimWorld, b: Box, at: Box): Edit[] =>
  accepted(moveBatch(0, b, valuesIn(b, w.value.bind(w)), valuesIn(b, w.generated.bind(w)), at, valuesIn(at, w.value.bind(w))));
/** A tool's batch between ticks: every edit written, then what the changed voxels wake, once (`applyEdits`' `written`). */
function applyBatch(w: SimWorld, sim: FluidSim, edits: readonly Edit[]): void {
  const before = edits.map((e) => w.value(e.x, e.y, e.z));
  for (const e of edits) expect(w.edit(e, { standingClass: (x, y, z) => w.classOf(x, y, z) })).toBe(true);
  const ks = edits.flatMap((e, k) => (w.value(e.x, e.y, e.z) === before[k] ? [] : [k]));
  const axis = (a: 'x' | 'y' | 'z'): Int32Array => Int32Array.from(ks, (k) => edits[k]![a]);
  sim.editedBatch({ n: ks.length, x: axis('x'), y: axis('y'), z: axis('z'), before: Uint32Array.from(ks, (k) => before[k]!) });
}
/** Ticks until nothing is pending. */
function toRest(sim: FluidSim): void {
  let ticks = 0;
  while (sim.pendingCount() > 0 && ticks++ < 2000) sim.tick();
  expect(sim.pendingCount(), 'at rest').toBe(0);
}

describe('fluidReturns (SP7e spec §6.4)', () => {
  test('the order of the cells cannot change the answer: 200 random batches, each in one order and in the reverse', () => {
    const next = testRng(13);
    const below = (n: number): number => next() % n;
    let came = 0;
    let stayed = 0;
    for (let round = 0; round < 200; round++) {
      const w = new FakeWorld();
      const box: Pos[] = [];
      for (let y = -1; y <= 6; y++) {
        for (let z = -1; z <= 6; z++) {
          for (let x = -1; x <= 6; x++) {
            const inside = Math.min(x, y, z) >= 0 && Math.max(x, y, z) <= 5;
            w.gen.set(keyOf(x, y, z), inside || below(3) > 0 ? WATER : ROCK);
            w.classes.set(keyOf(x, y, z), [CLASS_PERMANENT, CLASS_FINITE, CLASS_MISSING][below(3)]!);
            if (!inside) continue;
            box.push([x, y, z]);
            if (below(40) === 0) w.springs.add(keyOf(x, y, z));
          }
        }
      }
      const cells = Array.from({ length: 1 + below(60) }, () => box.splice(below(box.length), 1)[0]!);
      const rules = cells.map(() => below(4));
      const one = w.returns(cells, rules);
      const other = w.returns([...cells].reverse(), [...rules].reverse());
      for (const [k, back] of one) {
        expect(other.get(k), `batch ${round}, cell ${k}`).toBe(back);
        if (back === 1) came++;
        else stayed++;
      }
    }
    expect(came).toBeGreaterThan(500);
    expect(stayed).toBeGreaterThan(500);
  });

  /** Five sources in a row, x 0 … 4 in rock, a sixth beyond the far end that stands and is permanent. */
  const row = (): { w: FakeWorld; cells: Pos[] } => {
    const w = new FakeWorld();
    for (let x = 0; x <= 5; x++) w.gen.set(keyOf(x, 0, 0), WATER);
    w.classes.set(keyOf(5, 0, 0), CLASS_PERMANENT);
    return { w, cells: [0, 1, 2, 3, 4].map((x) => [x, 0, 0] as const) };
  };

  test('from the outside in: a row whose far end touches a permanent source comes back whole; past a cell that asks for nothing, it stays dry', () => {
    const whole = row();
    expect([...whole.w.returns(whole.cells, RETURN_TOUCH).values()]).toEqual([1, 1, 1, 1, 1]);
    const cut = row();
    expect([...cut.w.returns(cut.cells, [2, 2, 0, 2, 2]).values()]).toEqual([0, 0, 0, 1, 1]);
  });

  test('a whole pool emptied in one batch: all dry', () => {
    const w = new FakeWorld();
    const cells: Pos[] = [];
    for (let y = 0; y < 2; y++) for (let z = 0; z < 4; z++) for (let x = 0; x < 4; x++) cells.push([x, y, z]);
    for (const p of cells) {
      w.gen.set(keyOf(...p), WATER);
      w.classes.set(keyOf(...p), CLASS_PERMANENT);
    }
    expect(new Set(w.returns(cells, BOTH).values())).toEqual(new Set([0]));
  });

  test('what is not a standing permanent source of the same kind does not count', () => {
    /** An emptied source at the origin, its neighbour at x 1 generated as `gen`, holding `now`, of class `cls`. */
    const beside = (gen: number, now: number, cls: number, rules = BOTH): number => {
      const w = new FakeWorld();
      w.gen.set(keyOf(0, 0, 0), WATER);
      w.gen.set(keyOf(1, 0, 0), gen);
      w.now.set(keyOf(1, 0, 0), now);
      w.classes.set(keyOf(1, 0, 0), cls);
      return w.returns([[0, 0, 0]], rules).get(keyOf(0, 0, 0))!;
    };
    expect(beside(WATER, WATER, CLASS_PERMANENT), 'a standing permanent source').toBe(1);
    expect(beside(WATER, WATER, CLASS_PERMANENT, RETURN_OWN), 'the same, where touching is not asked').toBe(0);
    expect(beside(WATER, WATER, CLASS_FINITE), 'a finite source').toBe(0);
    expect(beside(WATER, WATER, CLASS_MISSING), 'a class that is missing').toBe(0);
    expect(beside(FLOW, FLOW, CLASS_PERMANENT), 'a level-1 flow').toBe(0);
    expect(beside(LAVA, LAVA, CLASS_PERMANENT), 'lava beside water').toBe(0);
    expect(beside(WATER, WATER | FLUID_FINITE, CLASS_PERMANENT), 'a source with bit 7').toBe(0);
    expect(beside(WATER, DRY, CLASS_PERMANENT), 'a source taken before').toBe(0);
    expect(beside(DRY, WATER, CLASS_PERMANENT), 'a source not generated').toBe(0);
    expect(beside(WATER, -1, CLASS_PERMANENT), 'a column not known').toBe(0);
  });
});

describe('fluidReturns, lava (SP7e spec §6.4)', () => {
  /** `lavaPool(walled)` as a `FakeWorld`, every class `cls`, and the box's cells. */
  const pool = (walled: boolean, cls = CLASS_PERMANENT): { w: FakeWorld; cells: Pos[] } => {
    const { world, box } = lavaPool(walled);
    const w = new FakeWorld();
    for (const p of voxels([-13, -13, -13, 13, 1, 13])) {
      w.gen.set(keyOf(...p), world.generated(...p));
      w.now.set(keyOf(...p), world.value(...p));
      w.classes.set(keyOf(...p), cls);
    }
    return { w, cells: [...voxels(box)] };
  };

  test('a box that takes the whole pool leaves it dry', () => {
    const { w } = pool(false);
    const cells: Pos[] = [...voxels([-12, -12, -12, 12, 0, 12])];
    expect(new Set(w.returns(cells, BOTH).values())).toEqual(new Set([0]));
  });

  test('the answer does not hang on the order', () => {
    const next = testRng(38);
    const { w, cells } = pool(false);
    for (let round = 0; round < 20; round++) {
      const order = [...cells];
      for (let i = order.length - 1; i > 0; i--) {
        const j = next() % (i + 1);
        [order[i], order[j]] = [order[j]!, order[i]!];
      }
      expect(new Set(w.returns(order, BOTH).values()), `order ${round}`).toEqual(new Set([1]));
    }
  });

  test('lava comes back by lava alone: water beside it does not count, nor small lava', () => {
    for (const [beside, cls, back] of [[LAVA, CLASS_PERMANENT, 1], [WATER, CLASS_PERMANENT, 0], [LAVA, CLASS_FINITE, 0]] as const) {
      const w = new FakeWorld();
      w.gen.set(keyOf(0, 0, 0), LAVA);
      w.gen.set(keyOf(1, 0, 0), beside);
      w.classes.set(keyOf(1, 0, 0), cls);
      expect([...w.returns([[0, 0, 0]], BOTH).values()], `${beside}, class ${cls}`).toEqual([back]);
    }
  });

  test('an unknown class refuses only where a cell touches standing lava', () => {
    const open = pool(false, CLASS_MISSING);
    expect(open.w.ask(open.cells, BOTH)).toBe('regenerating');
    const walled = pool(true, CLASS_MISSING);
    expect(new Set(walled.w.returns(walled.cells, BOTH).values()), 'walled in').toEqual(new Set([0]));
    // A spring's own voxel beside another spring whose class is unknown: back by rule (a), so nothing is refused.
    const spring = new FakeWorld();
    spring.gen.set(keyOf(0, 0, 0), LAVA);
    spring.gen.set(keyOf(1, 0, 0), LAVA);
    spring.springs.add(keyOf(0, 0, 0));
    expect([...spring.returns([[0, 0, 0]], BOTH).values()], 'a spring').toEqual([1]);
    // The same voxel, no spring: refused by its own rule (b) alone.
    spring.springs.clear();
    expect(spring.ask([[0, 0, 0]], RETURN_OWN), 'touching is not asked').toEqual(Uint8Array.of(0));
    expect(spring.ask([[0, 0, 0]], RETURN_TOUCH)).toBe('regenerating');
    // Water refuses nothing.
    spring.gen.set(keyOf(0, 0, 0), WATER);
    spring.gen.set(keyOf(1, 0, 0), WATER);
    expect(spring.ask([[0, 0, 0]], BOTH), 'water').toEqual(Uint8Array.of(0));
  });

  test('a cell that comes back through the others refuses nothing, in either order: only x −13 … −9 is known', () => {
    const { w, cells } = pool(false, CLASS_MISSING);
    for (const p of voxels([-13, -13, -13, -8, 1, 13])) w.classes.set(keyOf(...p), CLASS_PERMANENT);
    for (const order of [cells, [...cells].reverse()]) expect(new Set(w.returns(order, BOTH).values())).toEqual(new Set([1]));
  });
});

describe('returnRules (SP7e spec §6.4)', () => {
  test('both rules for a click that breaks a block and leaves dry air where a water source was generated; else none', () => {
    const e: Edit = { x: 0, y: 0, z: 0, op: 'set', value: DRY, expect: ROCK, looseFluid: true };
    expect(returnRules(e, DRY, WATER)).toBe(BOTH);
    expect(returnRules({ ...e, expect: WATER }, DRY, WATER), 'no block broken: the water taken from air').toBe(0);
    expect(returnRules({ ...e, expect: WATER, bucket: 'take' }, DRY, WATER), 'the empty bucket').toBe(0);
    expect(returnRules({ ...e, looseFluid: false }, DRY, WATER), 'an undo').toBe(0);
    expect(returnRules({ ...e, op: 'revert' }, DRY, WATER), 'a revert').toBe(0);
    expect(returnRules(e, FLOW, WATER), 'a ladder that held a flow').toBe(0);
    expect(returnRules(e, DRY, FLOW), 'generated as a flow').toBe(0);
  });

  test('a spring\'s own voxel alone for a tool\'s `still` edit, `set` or `revert`, that leaves dry air where a water source was generated', () => {
    const cut: Edit = { x: 0, y: 0, z: 0, op: 'set', value: DRY, expect: ROCK, still: true, tool: true };
    expect(returnRules(cut, DRY, WATER)).toBe(RETURN_OWN);
    expect(returnRules({ ...cut, expect: WATER }, DRY, WATER), 'the water itself cut').toBe(RETURN_OWN);
    expect(returnRules({ ...cut, op: 'revert' }, DRY, WATER), 'a move\'s source cell').toBe(RETURN_OWN);
    expect(returnRules({ ...cut, op: 'revert', still: false }, DRY, WATER), 'an undo\'s').toBe(0);
    expect(returnRules({ ...cut, value: ROCK }, ROCK, WATER), 'a block pasted').toBe(0);
    expect(returnRules(cut, DRY, FLOW), 'generated as a flow').toBe(0);
  });

  test('lava (SP7e spec §6.4): both rules for a click\'s break and for every `still` edit that leaves dry air where standing lava was generated', () => {
    const click: Edit = { x: 0, y: 0, z: 0, op: 'set', value: DRY, expect: ROCK, looseFluid: true };
    const cut: Edit = { x: 0, y: 0, z: 0, op: 'set', value: DRY, expect: LAVA, still: true, tool: true };
    const CONTACT = LAVA | 0x40;
    for (const generated of [LAVA, CONTACT]) {
      expect(returnRules(click, DRY, generated), 'a click').toBe(BOTH);
      expect(returnRules(cut, DRY, generated), 'a cut').toBe(BOTH);
      expect(returnRules({ ...cut, expect: DRY }, DRY, generated), 'a cut of a dry cell').toBe(BOTH);
      expect(returnRules({ ...cut, op: 'revert' }, DRY, generated), 'a move\'s source cell').toBe(BOTH);
    }
    expect(returnRules({ ...cut, still: false }, DRY, LAVA), 'an undo').toBe(0);
    expect(returnRules({ ...cut, op: 'revert', still: false }, DRY, LAVA), 'an undo\'s revert').toBe(0);
    expect(returnRules({ ...click, expect: LAVA, bucket: 'take' }, DRY, LAVA), 'the empty bucket').toBe(0);
    expect(returnRules({ ...cut, value: ROCK }, ROCK, LAVA), 'a block pasted').toBe(0);
    expect(returnRules(cut, DRY, (AIR << 8) | packFluid(FLUID_LAVA, 2)), 'generated as a flow').toBe(0);
    expect(returnRules(cut, DRY, (AIR << 8) | packFluid(FLUID_LAVA, 0, true)), 'generated as a fall').toBe(0);
  });

  test('dug rock beside endless lava stays air', () => {
    const click: Edit = { x: 0, y: 0, z: 0, op: 'set', value: DRY, expect: ROCK, looseFluid: true };
    expect(returnRules(click, DRY, ROCK)).toBe(0);
    expect(returnRules({ ...click, looseFluid: false, still: true, tool: true }, DRY, ROCK)).toBe(0);
    const { world } = lavaPool(false);
    expect(world.edit(breakIt(world, [12, -6, 0]), { standingClass: () => CLASS_PERMANENT })).toBe(true);
    expect([world.value(11, -6, 0), world.value(12, -6, 0)]).toEqual([LAVA, DRY]);
  });
});

describe('springOwnVoxel (SP7e spec §6.4)', () => {
  /** The generated world with `values` in rock, and `cave` at the origin column's voxels. */
  const read = (values: ReadonlyArray<readonly [Pos, number]>, cave = 0): GeneratedRead => {
    const m = new Map(values.map(([p, v]) => [keyOf(...p), v]));
    return { value: (x, y, z) => (y < -64 ? -1 : m.get(keyOf(x, y, z)) ?? ROCK), cave: () => cave };
  };

  test('a source between rock above and below, outside the caves; nothing else', () => {
    expect(springOwnVoxel(read([[[0, 5, 0], WATER]]), 0, 5, 0)).toBe(true);
    expect(springOwnVoxel(read([[[0, 5, 0], LAVA]]), 0, 5, 0), 'lava').toBe(true);
    expect(springOwnVoxel(read([[[0, 5, 0], WATER], [[0, 6, 0], DRY]]), 0, 5, 0), 'air above').toBe(false);
    expect(springOwnVoxel(read([[[0, 5, 0], WATER], [[0, 4, 0], DRY]]), 0, 5, 0), 'air below').toBe(false);
    expect(springOwnVoxel(read([[[0, 5, 0], WATER]], 1), 0, 5, 0), 'a cave byte').toBe(false);
    expect(springOwnVoxel(read([[[0, 5, 0], FLOW]]), 0, 5, 0), 'a flow').toBe(false);
    expect(springOwnVoxel(read([[[0, -64, 0], WATER]]), 0, -64, 0), 'the world\'s bottom is rock below').toBe(true);
  });

  test('two springs side by side: both', () => {
    const g = read([[[0, 5, 0], WATER], [[1, 5, 0], WATER]]);
    expect([springOwnVoxel(g, 0, 5, 0), springOwnVoxel(g, 1, 5, 0)]).toEqual([true, true]);
  });

  test('a block put on each of one spring or two side by side, then broken: they come back, also with every class missing', () => {
    const cases: Pos[][] = [[[0, 5, 0]], [[0, 5, 0], [1, 5, 0]]];
    for (const springs of cases) {
      for (const cls of [CLASS_PERMANENT, CLASS_MISSING]) {
        const w = createSimWorld({ x0: -16, y0: 0, z0: -16, w: 32, h: 16, d: 32 }, () => STONE);
        for (const p of springs) w.setFluid(...p, WATER_SOURCE);
        w.generate();
        const o = { standingClass: (): number => cls };
        for (const p of springs) expect(w.edit(place(STONE)(w, p), o)).toBe(true);
        for (const p of springs) expect(w.value(...p)).toBe(ROCK);
        for (const p of springs) {
          expect(w.edit(breakIt(w, p), o)).toBe(true);
          expect(w.value(...p), `${springs.length} springs, class ${cls}, at ${keyOf(...p)}`).toBe(WATER);
        }
      }
    }
  });

  test('a stone put on each of one spring or two side by side, then cut, or moved away: they stand again with no entry, also with every class missing (S §6.4, example 4)', () => {
    const at = boxOf(-8, 9, 0, 2, 1, 1);
    for (const n of [1, 2]) {
      for (const cls of [CLASS_PERMANENT, CLASS_MISSING]) {
        for (const tool of ['cut', 'move'] as const) {
          const w = createSimWorld({ x0: -16, y0: 0, z0: -16, w: 32, h: 16, d: 32 }, () => STONE);
          const src = boxOf(0, 5, 0, n, 1, 1);
          const springs = Array.from({ length: n }, (_, x): Pos => [x, 5, 0]);
          for (const p of springs) w.setFluid(...p, WATER_SOURCE);
          for (let x = at.x0; x < at.x0 + at.w; x++) w.setBlock(x, at.y0, at.z0, AIR);
          w.generate();
          const o = { standingClass: (): number => cls };
          for (const p of springs) expect(w.edit(place(STONE)(w, p), o)).toBe(true);
          const to = { ...at, w: n };
          for (const e of tool === 'cut' ? cutOf(w, src) : moveOf(w, src, to)) expect(w.edit(e, o)).toBe(true);
          const label = `${n} springs, class ${cls}, ${tool}`;
          for (const p of springs) expect([w.value(...p), w.entry(...p)], label).toEqual([WATER, NO_ENTRY]);
          if (tool === 'move') expect([...valuesIn(to, w.value.bind(w))], label).toEqual(springs.map(() => ROCK));
        }
      }
    }
  });
});

/**
 * The spec's glass room: a sea of sources y 1 … 12 over a stone floor, permanent; a `GLASS` shell round the inside
 * x 1 … 5, y 1 … 3, z 1 … 5, which is dry.
 */
function glassRoom() {
  const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 48, h: 24, d: 48 }, (y) => (y <= 0 ? STONE : AIR));
  for (let y = 1; y <= 12; y++) for (let z = -16; z < 32; z++) for (let x = -16; x < 32; x++) w.setFluid(x, y, z, WATER_SOURCE);
  w.generate();
  for (let y = 0; y <= 4; y++) {
    for (let z = 0; z <= 6; z++) {
      for (let x = 0; x <= 6; x++) w.write(x, y, z, x === 0 || x === 6 || y === 0 || y === 4 || z === 0 || z === 6 ? GLASS << 8 : DRY);
    }
  }
  const sim = createScenarioSim({ name: 'glassRoom', world: w, edits: [], seeds: [], meta: { box: [0, 0, 0, 7, 5, 7] } });
  return {
    w,
    sim,
    click: (make: (w: SimWorld, at: Pos) => Edit, at: Pos): void => applyScenarioEdit(w, sim, make(w, at)),
    rest: (): void => toRest(sim),
  };
}
const eighthsInside = (w: SimWorld): number => {
  let sum = 0;
  for (let y = 1; y <= 3; y++) for (let z = 1; z <= 5; z++) for (let x = 1; x <= 5; x++) sum += volumeOf(w.value(x, y, z) & 0xFF);
  return sum;
};

describe('dry rooms by hand (SP7e spec §6.4)', () => {
  test('a dry room stays dry when its torch is broken; its wall lets the sea in (S §6.4, examples 1-3)', () => {
    const { w, click, rest } = glassRoom();
    click(place(TORCH), [2, 2, 2]);
    click(breakIt, [2, 2, 2]);
    rest();
    expect(eighthsInside(w), 'dry').toBe(0);
    click(breakIt, [6, 2, 2]); // a wall block: it touches the sea
    expect(w.value(6, 2, 2)).toBe((AIR << 8) | WATER_SOURCE);
    rest();
    expect(eighthsInside(w)).toBeGreaterThan(0);
    click(place(GLASS), [6, 2, 2]);
    rest();
    expect(eighthsInside(w), 'the sea fed it: it recedes').toBe(0);
  });
});

describe('dry rooms by tool (SP7e spec §6.4)', () => {
  test('a room under the sea filled with water by hand and emptied with a cut: dry, and dry after 400 ticks', () => {
    const { w, sim, click, rest } = glassRoom();
    const pour = (_w: SimWorld, [x, y, z]: Pos): Edit => ({ x, y, z, op: 'set', value: WATER, expect: DRY, looseFluid: true });
    const inside = boxOf(1, 1, 1, 5, 3, 5);
    for (let y = 1; y <= 3; y++) for (let z = 1; z <= 5; z++) for (let x = 1; x <= 5; x++) click(pour, [x, y, z]);
    rest();
    expect(eighthsInside(w), 'full').toBe(8 * 75);
    applyBatch(w, sim, cutOf(w, inside));
    expect(eighthsInside(w), 'emptied').toBe(0);
    for (let t = 0; t < 400; t++) sim.tick();
    expect(eighthsInside(w), 'dry after 400 ticks').toBe(0);
  });

  test('a dry room under the sea moved away: its place inside the walls is not filled by the edit', () => {
    const { w, sim } = glassRoom();
    applyBatch(w, sim, moveOf(w, boxOf(1, 1, 1, 5, 3, 5), boxOf(1, 14, 1, 5, 3, 5)));
    expect(eighthsInside(w)).toBe(0);
  });

  test('a small lake of 5 × 5 × 2 sources moved 20 blocks: its old place is dry, the new one holds its 400 eighths, and the world as many as before', () => {
    const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 48, h: 16, d: 48 }, (y) => (y <= 2 ? STONE : AIR));
    const lake = boxOf(-10, 1, 0, 5, 2, 5);
    const at = { ...lake, x0: lake.x0 + 20 };
    for (let y = 1; y <= 2; y++) {
      for (let z = 0; z < 5; z++) for (let x = 0; x < 5; x++) w.setFluid(lake.x0 + x, y, z, WATER_SOURCE).setBlock(at.x0 + x, y, z, AIR);
    }
    w.generate();
    w.classOf = () => CLASS_FINITE;
    const sim = createScenarioSim({ name: 'movedLake', world: w, edits: [], seeds: [], meta: { box: [0, 0, 0, 0, 0, 0] } });
    const eighths = (b: Box): number => valuesIn(b, w.value.bind(w)).reduce((sum, v) => sum + volumeOf(v & 0xFF), 0);
    expect([eighths(lake), eighths(at), w.finiteEighths()]).toEqual([400, 0, 400]);
    applyBatch(w, sim, moveOf(w, lake, at));
    expect([eighths(lake), eighths(at), w.finiteEighths()], 'moved').toEqual([0, 400, 400]);
    toRest(sim);
    expect([eighths(lake), eighths(at), w.finiteEighths()], 'at rest').toEqual([0, 400, 400]);
  });

  test('a 4 × 4 × 4 cut in a small sea closes with nothing saved', () => {
    const b = { x0: 0, y0: 0, z0: 0, w: 32, h: 16, d: 32 };
    const w = createSimWorld(b, (y) => (y <= 0 ? STONE : AIR));
    for (let y = 1; y <= 12; y++) for (let z = 0; z < 32; z++) for (let x = 0; x < 32; x++) w.setFluid(x, y, z, WATER_SOURCE);
    w.generate();
    const sim = createScenarioSim({ name: 'seaCut', world: w, edits: [], seeds: [], meta: { box: [0, 0, 0, 0, 0, 0] } });
    const hole = boxOf(14, 9, 14, 4, 4, 4);
    applyBatch(w, sim, cutOf(w, hole));
    expect([...valuesIn(hole, w.value.bind(w))], 'the ticks bring the sea back, not the edit').toEqual(Array(64).fill(DRY));
    toRest(sim);
    let [differ, entries] = [0, 0];
    for (let y = 0; y < b.h; y++) {
      for (let z = 0; z < b.d; z++) {
        for (let x = 0; x < b.w; x++) {
          if (w.value(x, y, z) !== w.generated(x, y, z)) differ++;
          if (w.entry(x, y, z) !== NO_ENTRY) entries++;
        }
      }
    }
    expect([differ, entries]).toEqual([0, 0]);
  });
});

describe('endless lava comes back in the edit (SP7e spec §6.4)', () => {
  test('a 16 × 16 × 8 box cut from an endless lava pool: every cell is lava again in the same edit, no entry, nothing scheduled (S §6.4, example 5)', () => {
    const { world, box } = lavaPool(false);
    const sim = createScenarioSim({ name: 'cut', world, edits: [], seeds: [], meta: { box } });
    expect(cutBoxOf(world, sim, box)).toBe(0);
    for (const [x, y, z] of voxels(box)) expect([world.value(x, y, z), world.entry(x, y, z)]).toEqual([LAVA_SOURCE, NO_ENTRY]);
    expect(sim.pendingCount()).toBe(0);
  });

  test('the same box dry already, its walls gone: a cut over the whole place closes it, every cell lava again (S §6.4, "A limit, and a cost")', () => {
    const { world, box } = lavaPool(false);
    for (const p of voxels(box)) world.write(...p, DRY);
    const sim = createScenarioSim({ name: 'cut', world, edits: [], seeds: [], meta: { box } });
    expect(cutBoxOf(world, sim, box), 'the cells that changed').toBe(16 * 8 * 16);
    for (const p of voxels(box)) expect([world.value(...p), world.entry(...p)]).toEqual([LAVA, NO_ENTRY]);
  });

  test('the same box with walls round it stays dry; a wall broken gives that voxel its lava and 3 blocks of flow; put back, the lava recedes', () => {
    const { world, box } = lavaPool(true);
    const sim = createScenarioSim({ name: 'cut', world, edits: [], seeds: [], meta: { box } });
    expect(cutBoxOf(world, sim, box)).toBe(2048);
    toRest(sim);
    for (const [x, y, z] of voxels(box)) expect(world.value(x, y, z)).toBe(AIR << 8);
    // The wall voxel (−9, −10, 0), at the room's floor.
    applyScenarioEdit(world, sim, { x: -9, y: -10, z: 0, op: 'set', value: AIR << 8, expect: GLASS << 8, looseFluid: true });
    expect([world.value(-9, -10, 0), world.entry(-9, -10, 0)]).toEqual([LAVA_SOURCE, NO_ENTRY]);
    toRest(sim);
    const lit = [...voxels(box)].filter(([x, y, z]) => (world.value(x, y, z) & 0xFF) !== 0);
    expect(lit).toHaveLength(9); // half a diamond of radius 3 in front of the hole: 5 + 3 + 1
    expect(Math.max(...lit.map(([x, , z]) => x + 9 + Math.abs(z)))).toBe(3);
    applyScenarioEdit(world, sim, { x: -9, y: -10, z: 0, op: 'set', value: GLASS << 8, expect: LAVA_SOURCE, looseFluid: true });
    toRest(sim);
    for (const [x, y, z] of voxels(box)) expect(world.value(x, y, z)).toBe(AIR << 8);
  });

  test('a move\'s source cell generated as standing lava: lava again in an open pool, dry in a walled room', () => {
    for (const walled of [false, true]) {
      const { world, box: [x0, y0, z0, x1, y1, z1] } = lavaPool(walled);
      const inside = boxOf(x0, y0, z0, 2, 1, 1);
      const cells: Pos[] = [[x0, y0, z0], [x0 + 1, y0, z0]];
      // In the walled room the whole box is dry before the move.
      if (walled) for (const p of voxels([x0, y0, z0, x1, y1, z1])) world.write(...p, DRY);
      const sim = createScenarioSim({ name: 'move', world, edits: [], seeds: [], meta: { box: [0, 0, 0, 0, 0, 0] } });
      const edits = moveOf(world, inside, { ...inside, y0: 2 });
      expect(edits.filter((e) => e.op === 'revert'), 'both source cells are sent').toHaveLength(2);
      for (const e of edits) if (e.op === 'revert') expect(editedValue(e, e.expect, LAVA), 'dry air before the rule').toBe(DRY);
      applyBatch(world, sim, edits);
      expect(cells.map((p) => world.value(...p)), walled ? 'walled' : 'open').toEqual(walled ? [DRY, DRY] : [LAVA, LAVA]);
    }
  });
});
