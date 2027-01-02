/** The sounds of an edit's reply (SP8c1 spec §5.1). Values are `state << 8 | fluid`. */
import { describe, expect, test } from 'vitest';
import type { SoundKey } from '../../src/audio/keys';
import { editSounds, NO_ENTRY_VALUE, oldAndNew } from '../../src/audio/model/editSounds';
import { createRand } from '../../src/audio/rand';
import type { At, SoundAsk } from '../../src/audio/types';
import { NO_ENTRY } from '../../src/sim/diffStore';
import type { Edit } from '../../src/sim/edits';
import type { EditOutcome } from '../../src/ui/world/editPath';
import { FLUID_FINITE, FLUID_LAVA, FLUID_NONE, FLUID_WATER, LAVA_SOURCE, NO_FLUID, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, GLASS, GRASS_BLOCK, ICE, LADDER, OAK_PLANKS, PACKED_ICE, REGISTRY, SAND, STONE, TORCH } from '../../src/world/blocks/index';

const FERN = REGISTRY.parseStateKey('fern');
const of = (state: number, fluid = NO_FLUID): number => ((state << 8) | fluid) >>> 0;
const DRY = of(AIR);
const WATER = of(AIR, WATER_SOURCE);
const LAVA = of(AIR, LAVA_SOURCE);
const OWN_WATER = of(AIR, WATER_SOURCE | FLUID_FINITE);
const OWN_LAVA = of(AIR, LAVA_SOURCE | FLUID_FINITE);

/** One voxel: the value it held, the value it holds, and its edit's other fields. */
type Cell = readonly [prev: number, next: number, edit?: Partial<Edit>];
const edit = (x: number, expected: number, value: number, more: Partial<Edit> = {}): Edit =>
  ({ x, y: 64, z: 0, op: 'set', value, expect: expected, ...more });
const click: Partial<Edit> = { looseFluid: true };
const accepted = (cells: readonly Cell[], takenFluid = FLUID_NONE, takenEighths = 0): EditOutcome => ({
  ok: true, prev: Uint32Array.from(cells, (c) => c[0]), next: Uint32Array.from(cells, (c) => c[1]),
  gathered: new Int32Array(0), gatheredPrev: new Uint32Array(0), gatheredNext: new Uint32Array(0), takenFluid, takenEighths,
});
const unread: At = () => { throw new Error('the generated value is not needed'); };
const asked = (cells: readonly Cell[], generated: At = unread, seed = 1): SoundAsk[] =>
  editSounds(cells.map(([prev, next, more], x) => edit(x, prev, next, more)), accepted(cells), generated, createRand(seed));
const heard = (edits: readonly Edit[], out: EditOutcome, generated: At = unread): SoundKey[] =>
  editSounds(edits, out, generated, createRand(1)).map((a) => a.key);
const one = (prev: number, next: number, more: Partial<Edit> = {}, generated: At = unread): SoundKey[] =>
  asked([[prev, next, more]], generated).map((a) => a.key);

test("NO_ENTRY_VALUE is the sim's NO_ENTRY", () => {
  expect(NO_ENTRY_VALUE).toBe(NO_ENTRY);
});

describe('one block', () => {
  test('gone: the break of the old one; put: the place of the new one; changed for another: the place of the new one', () => {
    expect(one(of(STONE), DRY, click)).toEqual(['block.stone.break']);
    expect(one(DRY, of(OAK_PLANKS), click)).toEqual(['block.wood.place']);
    expect(one(of(STONE), of(SAND))).toEqual(['block.sand.place']);
  });

  test('the fluid that a block leaves or takes the place of is not heard', () => {
    expect(one(of(STONE), WATER)).toEqual(['block.stone.break']);
    expect(one(WATER, of(STONE), click)).toEqual(['block.stone.place']);
    expect(one(of(LADDER, WATER_SOURCE), WATER, click)).toEqual(['block.wood.break']);
  });

  test('at once, at the level and the cut of its state', () => {
    expect(asked([[of(STONE), DRY]])).toEqual([{ key: 'block.stone.break', gainDb: 0, delayS: 0, cutS: 0 }]);
    expect(asked([[of(FERN), DRY]])).toEqual([{ key: 'block.grass.break', gainDb: -6, delayS: 0, cutS: Math.fround(0.12) }]);
    expect(asked([[DRY, of(TORCH)]])).toEqual([{ key: 'block.wood.place', gainDb: -6, delayS: 0, cutS: 0 }]);
  });

  test('two edits: each its own', () => {
    expect(asked([[of(STONE), DRY], [of(FERN), DRY]]).map((a) => [a.key, a.gainDb, a.delayS])).toEqual([
      ['block.stone.break', 0, 0], ['block.grass.break', -6, 0],
    ]);
  });
});

describe('buckets', () => {
  const take = edit(0, WATER, DRY, { looseFluid: true, bucket: 'take' });

  test.each([[FLUID_WATER, WATER, 'fluid.water.splash'], [FLUID_LAVA, LAVA, 'fluid.lava.splash']] as const)('filled with fluid %i', (fluid, was, key) => {
    expect(heard([take], accepted([[was, DRY]], fluid, 8))).toEqual([key]);
    // Gathered from the voxels round it: its own held less.
    expect(heard([take], accepted([[was + 5, DRY]], fluid, 8))).toEqual([key]);
  });

  test('filled from the sea, which answers "permanent": a water splash', () => {
    expect(heard([take], { ok: false, why: 'permanent', takenFluid: FLUID_WATER, takenEighths: 8 })).toEqual(['fluid.water.splash']);
  });

  test('a take of 5 eighths leaves the bucket empty: silent', () => {
    expect(heard([take], accepted([[WATER + 3, DRY]], FLUID_WATER, 5))).toEqual([]);
  });

  test('a take refused for another reason: silent', () => {
    expect(heard([take], { ok: false, why: 'changed' })).toEqual([]);
  });

  test('poured: water or lava, into a block that holds fluid too', () => {
    expect(one(DRY, OWN_WATER, click)).toEqual(['fluid.water.splash']);
    expect(one(DRY, OWN_LAVA, click)).toEqual(['fluid.lava.splash']);
    expect(one(of(LADDER), of(LADDER, WATER_SOURCE | FLUID_FINITE), click)).toEqual(['fluid.water.splash']);
    expect(one(WATER, OWN_LAVA, click)).toEqual(['fluid.lava.splash']);
  });

  test('the undo of a bucket of lava is a lava splash, and so is its redo', () => {
    expect(one(OWN_LAVA, DRY)).toEqual(['fluid.lava.splash']);
    expect(one(DRY, OWN_LAVA)).toEqual(['fluid.lava.splash']);
  });

  test.each([2, 5, 8])('a take that gathered, %i voxels in all: its undo and its redo are one splash each, as the take was', (n) => {
    const cells = Array.from({ length: n }, (): Cell => [DRY, OWN_WATER + 7]);
    const one = [{ key: 'fluid.water.splash', gainDb: 0, delayS: 0, cutS: 0 }];
    const back = cells.map(([prev, next]): Cell => [next, prev]);
    for (let seed = 0; seed < 8; seed++) {
      expect(asked(cells, unread, seed)).toEqual(one);
      expect(asked(back, unread, seed)).toEqual(one);
      expect(asked(cells.map((): Cell => [OWN_LAVA, DRY]), unread, seed)).toEqual([{ ...one[0], key: 'fluid.lava.splash' }]);
    }
  });

  test('9 voxels of water, or two fluids at once, are no bucket: as ever', () => {
    expect(asked(Array.from({ length: 9 }, (): Cell => [DRY, OWN_WATER])).length).toBeGreaterThanOrEqual(3);
    expect(asked([[DRY, OWN_WATER], [DRY, OWN_LAVA]]).map((a) => a.key)).toEqual(['fluid.water.splash', 'fluid.lava.splash']);
  });

  test('a pour that added nothing: silent', () => {
    expect(one(OWN_WATER, OWN_WATER, click)).toEqual([]);
    expect(one(NO_ENTRY, NO_ENTRY, click)).toEqual([]);
  });

  test('the same fluid with another mark: silent', () => {
    expect(one(NO_ENTRY, OWN_WATER, {}, () => WATER)).toEqual([]);
  });
});

test.each(['unloaded', 'regenerating', 'changed', 'noProto', 'full', 'failed'] as const)('refused "%s": silent', (why) => {
  expect(heard([edit(0, of(STONE), DRY, click)], { ok: false, why })).toEqual([]);
});

test('no edits: silent', () => {
  expect(asked([])).toEqual([]);
});

describe('the block that was there and the one that is (Review Focus 2)', () => {
  test('a click on generated ice: glass, then a small splash', () => {
    for (const ice of [ICE, PACKED_ICE]) {
      expect(asked([[NO_ENTRY, WATER, { ...click, expect: of(ice) }]], () => of(ice))).toEqual([
        { key: 'block.glass.break', gainDb: 0, delayS: 0, cutS: 0 },
        { key: 'fluid.water.splash', gainDb: -8, delayS: 0.08, cutS: 0 },
      ]);
    }
  });

  test('a tool on generated ice: glass alone; so is glass with water behind it', () => {
    expect(one(NO_ENTRY, DRY, { still: true, tool: true }, () => of(ICE))).toEqual(['block.glass.break']);
    expect(one(of(GLASS), WATER)).toEqual(['block.glass.break']);
  });

  test('undo with generatedExpect: the old block is the generated one, not expect 0', () => {
    const e = edit(3, 0, DRY, { tool: true, generatedExpect: true });
    expect(oldAndNew(e, NO_ENTRY, DRY, () => of(STONE))).toEqual([of(STONE), DRY]);
    expect(one(NO_ENTRY, DRY, { expect: 0, tool: true, generatedExpect: true }, () => of(STONE))).toEqual(['block.stone.break']);
  });

  test('revert with still over generated ice: air, so no place', () => {
    const move: Partial<Edit> = { op: 'revert', value: 0, still: true, tool: true };
    expect(one(of(STONE), DRY, move, () => of(ICE))).toEqual(['block.stone.break']);
  });

  test('the same over generated stone: next NO_ENTRY, so the stone is placed', () => {
    const move: Partial<Edit> = { op: 'revert', value: 0, still: true, tool: true };
    expect(one(of(OAK_PLANKS), NO_ENTRY, move, () => of(STONE))).toEqual(['block.stone.place']);
    expect(one(DRY, NO_ENTRY, move, () => of(STONE))).toEqual(['block.stone.place']);
  });

  test("generated answers −1: the edit's own expect and value", () => {
    const e = edit(0, of(STONE), of(SAND));
    expect(oldAndNew(e, NO_ENTRY, NO_ENTRY, () => -1)).toEqual([of(STONE), of(SAND)]);
    expect(one(NO_ENTRY, DRY, { expect: of(STONE) }, () => -1)).toEqual(['block.stone.break']);
  });

  test('the generated value is asked at the edit\'s own voxel, and only where there is no entry', () => {
    const at: number[][] = [];
    oldAndNew({ ...edit(-5, 0, 0), y: -60, z: 9 }, NO_ENTRY, DRY, (x, y, z) => { at.push([x, y, z]); return of(STONE); });
    expect(at).toEqual([[-5, -60, 9]]);
    expect(oldAndNew(edit(0, 0, 0), of(SAND), of(STONE), unread)).toEqual([of(SAND), of(STONE)]);
  });
});

describe('3 edits or more at once', () => {
  const DELAYS = [0, 0.05, 0.1, 0.15];
  const SEEDS = Array.from({ length: 16 }, (_, i) => i);

  test('32,768 edits: 3 or 4 sounds within 0.15 s, the commonest first, at most 256 `generated` calls a side', () => {
    // A box of 32 a side, by rows of x: a wall of sand at x 0, a fifth of it planks, the rest stone.
    const was = (x: number): number => of(x % 32 === 0 ? SAND : x % 5 === 0 ? OAK_PLANKS : STONE);
    const cells = Array.from({ length: 32_768 }, (): Cell => [NO_ENTRY, DRY]);
    const counts = new Set<number>();
    for (const seed of SEEDS) {
      let calls = 0;
      const asks = asked(cells, (x) => { calls++; return was(x); }, seed);
      counts.add(asks.length);
      expect(calls).toBeGreaterThan(128);
      expect(calls).toBeLessThanOrEqual(256);
      expect(asks.slice(0, 3).map((a) => a.key)).toEqual(['block.stone.break', 'block.wood.break', 'block.sand.break']);
      expect(asks.map((a) => a.delayS)).toEqual(DELAYS.slice(0, asks.length));
    }
    expect([...counts].sort()).toEqual([3, 4]);
  });

  test.each([[15, 15, 15], [5, 16, 16], [9, 16, 16], [3, 10, 20], [16, 16, 16]])('a box of %i x %i x %i with a wall of sand at x 0: the stone first', (w, h, d) => {
    const cells = Array.from({ length: w * h * d }, (_, k): Cell => [of(k % w === 0 ? SAND : STONE), DRY]);
    for (const seed of SEEDS) {
      expect(asked(cells, unread, seed).slice(0, 2).map((a) => a.key)).toEqual(['block.stone.break', 'block.sand.break']);
    }
  });

  test('undone, 256 calls on the other side', () => {
    let calls = 0;
    const cells = Array.from({ length: 32_768 }, (): Cell => [DRY, NO_ENTRY, { op: 'revert', value: 0 }]);
    expect(new Set(asked(cells, () => { calls++; return of(STONE); }).map((a) => a.key))).toEqual(new Set(['block.stone.place']));
    expect(calls).toBeLessThanOrEqual(256);
  });

  test('the few blocks that changed among thousands that did not are heard', () => {
    const cells = Array.from({ length: 32_768 }, (_, k): Cell => [k >= 777 && k < 780 ? of(SAND) : DRY, DRY]);
    expect(asked(cells).map((a) => a.key)).toEqual(['block.sand.break', 'block.sand.break', 'block.sand.break']);
  });

  test('no more sounds than blocks that changed', () => {
    expect(asked([[of(STONE), DRY], [DRY, DRY], [DRY, DRY]]).map((a) => a.key)).toEqual(['block.stone.break']);
    expect(asked([[DRY, DRY], [DRY, DRY], [DRY, DRY]])).toEqual([]);
  });

  test('fewer materials than sounds: round again from the commonest', () => {
    const cells: Cell[] = [[of(SAND), DRY], [of(STONE), DRY], [of(STONE), DRY], [of(STONE), DRY]];
    for (const seed of SEEDS) {
      const keys = asked(cells, unread, seed).map((a) => a.key);
      expect(keys).toEqual(['block.stone.break', 'block.sand.break', 'block.stone.break', 'block.sand.break'].slice(0, keys.length));
    }
  });

  test('ties go to the first seen, and a batch leaves nothing to the next', () => {
    const cells: Cell[] = [[DRY, of(SAND)], [of(STONE), DRY], [DRY, OWN_LAVA]];
    for (let i = 0; i < 2; i++) expect(asked(cells).map((a) => a.key)).toEqual(['block.sand.place', 'block.stone.break', 'fluid.lava.splash']);
    expect(asked([...cells].reverse()).map((a) => a.key)).toEqual(['fluid.lava.splash', 'block.stone.break', 'block.sand.place']);
  });

  test("a set's level is its loudest block's: plants alone are quiet and cut, among grass blocks they are not", () => {
    const plants: Cell[] = [[of(FERN), DRY], [of(FERN), DRY], [of(FERN), DRY]];
    for (const a of asked(plants)) expect([a.key, a.gainDb, a.cutS]).toEqual(['block.grass.break', -6, Math.fround(0.12)]);
    for (const a of asked([...plants, [of(GRASS_BLOCK), DRY]])) expect([a.key, a.gainDb, a.cutS]).toEqual(['block.grass.break', 0, 0]);
  });
});
