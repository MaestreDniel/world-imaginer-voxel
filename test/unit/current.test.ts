import { describe, expect, test } from 'vitest';
import { currentInto } from '../../src/player/current';
import type { VoxelReader } from '../../src/player/physics';
import { BUCKET_WATER } from '../../src/player/interaction';
import { createWalkState, setFeet, walkTick, type WalkReader } from '../../src/player/walk';
import type { Edit } from '../../src/sim/edits';
import { FLUID_LAVA, FLUID_WATER, fluidLevel, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';
import { bandOf, runScenario } from '../harness/simScenarios';
import { createSimWorld } from '../harness/simWorld';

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
  test('small water counts a dry lip from 2 eighths on; a film of 1 at rest on full water does not', () => {
    const open = (x: number, y: number): number => (y < 10 && x < 1 ? STONE : AIR);
    const lip = (byte: number, under: number): [number, number, number, number] => at(world({ '0,10,0': byte, '1,9,0': under }, open));
    expect(lip(small(1), small(8)), 'a film').toEqual([1, 0, 0, 0]);
    for (const n of [2, 3, 7]) expect(lip(small(n), small(8)), `${n} eighths`).toEqual([1, 1, 0, 0]);
    expect(lip(small(2), FALL), 'over a fall').toEqual([1, 1, 0, 0]);
    // The threshold is small water's alone: a stream's last level holds 1 eighth and goes over its lip.
    expect(lip(flow(7), FALL), 'a stream of 1 eighth').toEqual([1, 1, 0, 0]);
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

describe('a pond the engine brought to rest', () => {
  /** A 4 × 4 pit, 3 deep (y −2 … 0), in stone, filled with buckets but for the first 13 of its top; run to rest. */
  const pond = (): WalkReader => {
    const w = createSimWorld({ x0: -16, y0: -8, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
    const pour: Edit[] = [];
    for (let y = -2; y <= 0; y++) {
      for (let z = 0; z < 4; z++) {
        for (let x = 0; x < 4; x++) {
          w.setBlock(x, y, z, AIR);
          if (y < 0 || 4 * z + x >= 13) pour.push({ x, y, z, op: 'set', value: BUCKET_WATER, expect: 0, still: true });
        }
      }
    }
    w.generate();
    expect(runScenario({ name: 'pond', world: w, seeds: [], edits: [pour], meta: { box: bandOf(w) } }, 2000).atRest).toBe(true);
    return {
      blockAt: (x, y, z) => { const v = w.value(x, y, z); return v < 0 ? -1 : v >> 8; },
      fluidAt: (x, y, z) => { const v = w.value(x, y, z); return v < 0 ? 0 : v & 0xFF; },
      publishedAt: () => true,
      heightAt: () => 1,
    };
  };

  test('pushes nowhere, and a swimmer who presses no direction stays over the same spot', () => {
    const r = pond();
    const top: number[] = [];
    const drift: string[] = [];
    const out = new Float64Array(3);
    for (let z = 0; z < 4; z++) {
      for (let x = 0; x < 4; x++) {
        const f = r.fluidAt(x, 0, z);
        top.push(f === 0 ? 0 : 8 - fluidLevel(f));
        currentInto(r, x, 0, z, x, 0, z, out);
        if (out[0] !== 0 || out[1] !== 0 || out[2] !== 0) drift.push(`push at ${x},${z}: ${[...out]}`);
        // 2 s at the surface, Space held on 2 ticks of 3.
        const b = createWalkState();
        setFeet(b, x + 0.5, -0.6, z + 0.5);
        for (let i = 0; i < 40; i++) walkTick(b, r, 0, 0, i % 3 !== 0, false, false, true);
        if (b.x !== x + 0.5 || b.z !== z + 0.5) drift.push(`drift from ${x},${z}: ${b.x - x - 0.5},${b.z - z - 0.5}`);
      }
    }
    // The case: films of 1 eighth beside dry voxels, all over full water.
    expect(top).toContain(0);
    expect(top).toContain(1);
    expect(drift).toEqual([]);
  });
});
