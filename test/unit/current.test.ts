import { describe, expect, test } from 'vitest';
import { currentInto } from '../../src/player/current';
import type { VoxelReader } from '../../src/player/physics';
import { FLUID_LAVA, FLUID_WATER, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';

const flow = (level: number): number => packFluid(FLUID_WATER, level);
const small = (n: number): number => packFluid(FLUID_WATER, 8 - n, false, false, true);
const FALL = packFluid(FLUID_WATER, 0, true);
/** Stone below y 10, air above; `cells` are fluid bytes by "x,y,z". */
function world(cells: Readonly<Record<string, number>>, state: (x: number, y: number, z: number) => number = (_x, y) => (y < 10 ? STONE : AIR)): VoxelReader {
  return { blockAt: state, fluidAt: (x, y, z) => cells[`${x},${y},${z}`] ?? 0, publishedAt: () => true };
}
/** The push of voxel (0, 10, 0) alone: its water count and its vector. */
function at(r: VoxelReader): [number, number, number, number] {
  const out = new Float64Array(3);
  const n = currentInto(r, 0, 10, 0, 0, 10, 0, out);
  return [n, out[0]! + 0, out[1]! + 0, out[2]! + 0];
}

describe('what pushes (SP7e spec §8)', () => {
  test('still water does not: the sea, a lake at level 0, a pond of small water at rest, dry air, lava', () => {
    expect(at(world({ '0,10,0': WATER_SOURCE, '1,10,0': WATER_SOURCE }))).toEqual([1, 0, 0, 0]);
    expect(at(world({ '0,10,0': WATER_SOURCE, '1,10,0': flow(1) })), 'level 0 beside a flow').toEqual([1, 0, 0, 0]);
    expect(at(world({ '0,10,0': small(4), '1,10,0': small(4), '-1,10,0': small(3) }))).toEqual([1, 0, 0, 0]);
    expect(at(world({}))).toEqual([0, 0, 0, 0]);
    expect(at(world({ '0,10,0': packFluid(FLUID_LAVA, 2), '1,10,0': packFluid(FLUID_LAVA, 4) }))).toEqual([0, 0, 0, 0]);
  });
  test('a stream points down its levels', () => {
    expect(at(world({ '-1,10,0': flow(2), '0,10,0': flow(3), '1,10,0': flow(4) }))).toEqual([1, 1, 0, 0]);
    const [, x, y, z] = at(world({ '0,10,0': flow(3), '1,10,0': flow(4), '0,10,1': flow(4) }));
    expect(x).toBeCloseTo(Math.SQRT1_2, 12);
    expect(z).toBeCloseTo(Math.SQRT1_2, 12);
    expect(y).toBe(0);
  });
  test('small water pushes from a difference of 2 on', () => {
    expect(at(world({ '0,10,0': small(4), '1,10,0': small(3) }))).toEqual([1, 0, 0, 0]);
    expect(at(world({ '0,10,0': small(4), '1,10,0': small(2) }))).toEqual([1, 1, 0, 0]);
    // East fuller by 2: 4 − 6 = −2 toward it, so the push is away from it.
    expect(at(world({ '0,10,0': small(4), '1,10,0': small(6) })), 'a side fuller by 2').toEqual([1, -1, 0, 0]);
  });
  test('a side of falling water or of lava counts nothing, also over water', () => {
    // Volume 5; east a flow of volume 4: +1. South a fall (volume 8) or lava (volume 2), each over water: nothing, not
    // −3 or +3 as water at rest, not +5 as a dry lip.
    const stream = { '0,10,0': flow(3), '1,10,0': flow(4), '0,9,1': FALL };
    expect(at(world({ ...stream, '0,10,1': FALL })), 'falling water').toEqual([1, 1, 0, 0]);
    expect(at(world({ ...stream, '0,10,1': packFluid(FLUID_LAVA, 6) })), 'lava').toEqual([1, 1, 0, 0]);
  });
  test('the lip of a fall pushes with the full volume', () => {
    // Volume 5; east dry over water: +5; north a fuller flow (volume 6): −1 toward it, so +1 south.
    const open = (x: number, y: number): number => (y < 10 && x < 1 ? STONE : AIR);
    const [, x, , z] = at(world({ '0,10,0': flow(3), '1,9,0': FALL, '0,10,-1': flow(2) }, open));
    expect(x / z).toBeCloseTo(5, 12);
    expect(Math.hypot(x, z)).toBeCloseTo(1, 12);
    expect(at(world({ '0,10,0': flow(3) }, open)), 'dry over no water').toEqual([1, 0, 0, 0]);
    expect(at(world({ '0,10,0': flow(3), '1,9,0': FALL }, (_x, y) => (y < 10 ? STONE : _x === 1 ? STONE : AIR))), 'a block').toEqual([1, 0, 0, 0]);
    expect(at(world({ '0,10,0': flow(3), '1,9,0': FALL }, (cx) => (cx === 1 ? -1 : AIR))), 'not published').toEqual([1, 0, 0, 0]);
  });
  test('a fall pushes straight down', () => {
    expect(at(world({ '0,10,0': FALL, '1,10,0': flow(3) }))).toEqual([1, 0, -1, 0]);
  });
  test('the mean over the water voxels of the box, still ones counted', () => {
    const out = new Float64Array(3);
    const r = world({ '0,10,0': FALL, '0,11,0': FALL, '1,10,0': WATER_SOURCE, '1,11,0': WATER_SOURCE });
    expect(currentInto(r, 0, 10, 0, 1, 12, 0, out)).toBe(4);
    expect([...out]).toEqual([0, -0.5, 0]);
  });
});
