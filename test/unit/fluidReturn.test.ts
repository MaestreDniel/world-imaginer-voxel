/**
 * When an emptied voxel's generated fluid comes back in the edit (SP7e spec §6.4, `fluidReturn.ts`): `fluidReturns` over
 * maps of voxels, `springOwnVoxel`, a block put on a spring and broken, and the spec's glass room on the sea floor, by
 * `SimWorld.edit` and the tick engine. The rule over the store is `simEdits.test.ts`'.
 */
import { describe, expect, test } from 'vitest';
import { returnRules, type Edit } from '../../src/sim/edits';
import { fluidReturns, RETURN_OWN, RETURN_TOUCH, springOwnVoxel, type EmptiedCells, type GeneratedRead, type ReturnRead } from '../../src/sim/fluidReturn';
import { CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT } from '../../src/sim/permanence';
import { FLUID_FINITE, FLUID_WATER, LAVA_SOURCE, packFluid, volumeOf, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, GLASS, STONE, TORCH } from '../../src/world/blocks/index';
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

  /** The cells emptied in `now`, asked by `rules` (one for all, or one each), answered as positions → came back. */
  returns(cells: readonly Pos[], rules: number | readonly number[]): Map<string, number> {
    for (const p of cells) this.now.set(keyOf(...p), DRY);
    const axis = (a: 0 | 1 | 2): Int32Array => Int32Array.from(cells, (p) => p[a]);
    const batch: EmptiedCells = {
      n: cells.length, x: axis(0), y: axis(1), z: axis(2), rules: Uint8Array.from(cells, (_, i) => (typeof rules === 'number' ? rules : rules[i]!)),
    };
    const back = fluidReturns(batch, this);
    if (back === 'regenerating') throw new Error('regenerating');
    expect(back).toHaveLength(cells.length);
    return new Map(cells.map((p, i) => [keyOf(...p), back[i]!]));
  }
}

/** A click over `w` that puts the block `state` at a voxel, or that breaks the block there. */
const place = (state: number) => (w: SimWorld, [x, y, z]: Pos): Edit => ({ x, y, z, op: 'set', value: state << 8, expect: w.value(x, y, z), looseFluid: true });
const breakIt = place(AIR);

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
    expect(returnRules(e, DRY, LAVA), 'generated as lava').toBe(0);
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
    click: (make: (w: SimWorld, at: Pos) => Edit, at: Pos): void => applyScenarioEdit(w, sim, make(w, at)),
    /** Ticks until nothing is pending. */
    rest: (): void => {
      let ticks = 0;
      while (sim.pendingCount() > 0 && ticks++ < 2000) sim.tick();
      expect(sim.pendingCount(), 'at rest').toBe(0);
    },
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
