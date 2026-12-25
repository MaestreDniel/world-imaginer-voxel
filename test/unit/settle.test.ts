import { describe, expect, test } from 'vitest';
import { CAVE_BIOME, MIN_Y } from '../../src/core/constants';
import { Xoshiro128 } from '../../src/core/rng';
import { createSettleScratch, seedSectionsOf, settleWindow, type SettleFar, type SettleScratch } from '../../src/gen/fluids/settle';
import { FLUID_LAVA, FLUID_WATER, fluidType, LAVA_SOURCE, NO_FLUID, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, COBBLESTONE, FLUID_MODE, SANDSTONE, STONE } from '../../src/world/blocks/index';
import { FLUID_MODE_DISPLACE, FLUID_MODE_HOLD } from '../../src/world/blocks/kinds';
import { ProtoWorld as World, planeWorld as plane, randomProtoWorld as randomWorld, rockWorld as rock, staircaseWorld as staircase } from '../harness/protoWorld';

/** The abyss's cave byte (nibble 3 in bits 4-7). */
const ABYSS_CAVE = CAVE_BIOME.abyss << 4;
const water = (level: number, falling = false, unsettled = false): number => packFluid(FLUID_WATER, level, falling, unsettled);
const lava = (level: number, falling = false, unsettled = false): number => packFluid(FLUID_LAVA, level, falling, unsettled);

interface Settled {
  visits: number;
  /** The sink's calls in order, as `x,y,z` → byte. */
  set: Map<string, number>;
  /** The sink's calls in order, as `x,y,z=byte` strings. */
  calls: string[];
  s: SettleScratch;
  /** The flow sink's calls in order, as `x,y,z=type` strings (two phases only, `springs` given). */
  flow: string[];
  /** The final byte: the sink's, else the proto's. */
  at(x: number, y: number, z: number): number;
}

interface SettleOptions { box?: number[]; s?: SettleScratch; stop?: () => boolean; modes?: ArrayLike<number>; seeds?: Int32Array; springs?: Int32Array; far?: SettleFar }

/** One settle of `w`; with `springs`, the two-phase settle (SP7b spec §3.3) with a flow sink. */
function settle(w: World, o: SettleOptions = {}): Settled {
  const set = new Map<string, number>();
  const calls: string[] = [];
  const flow: string[] = [];
  const s = o.s ?? createSettleScratch();
  const seeds = o.seeds ?? w.seeds();
  const box = Int32Array.from(o.box ?? [w.x0, w.z0, w.x1, w.z1]);
  const sink = { set(x: number, y: number, z: number, byte: number) { set.set(`${x},${y},${z}`, byte); calls.push(`${x},${y},${z}=${byte}`); } };
  const flowSink = { flow(x: number, y: number, z: number, type: number) { flow.push(`${x},${y},${z}=${type}`); } };
  const stop = o.stop ?? (() => false);
  const visits = o.springs === undefined
    ? settleWindow(w, seeds, seeds.length, box, sink, s, stop, o.modes ?? FLUID_MODE, null, 0, null, o.far)
    : settleWindow(w, seeds, seeds.length, box, sink, s, stop, o.modes ?? FLUID_MODE, o.springs, o.springs.length, flowSink, o.far);
  return { visits, set, calls, s, flow, at: (x, y, z) => set.get(`${x},${y},${z}`) ?? w.fluid(x, y, z) };
}

describe('settleWindow: the converged shapes (SP7a spec §4.1, §13.7)', () => {
  test("F1's diamond: one source on a plane gives levels 1 … 7 at Manhattan distance 1 … 7 and nothing beyond (113 voxels)", () => {
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
    const r = settle(w);
    expect(r.set.size).toBe(112);
    let count = 0;
    for (let z = -12; z <= 12; z++) {
      for (let x = -12; x <= 12; x++) {
        const m = Math.abs(x) + Math.abs(z);
        expect(r.at(x, 1, z)).toBe(m === 0 ? WATER_SOURCE : m <= 7 ? water(m) : NO_FLUID);
        expect(r.at(x, 2, z)).toBe(NO_FLUID);
        if (r.at(x, 1, z) !== NO_FLUID) count++;
      }
    }
    expect(count).toBe(113);
  });

  test('a fall: a source on a 1 × 1 pillar 9 high gives falling voxels on each side down to the plane and spills of radius 7 from each landing', () => {
    const w = plane();
    for (let y = 1; y <= 9; y++) w.setBlock(0, y, 0, STONE);
    w.setFluid(0, 10, 0, WATER_SOURCE);
    const r = settle(w);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      expect(r.at(dx, 10, dz)).toBe(water(1));
      for (let y = 1; y <= 9; y++) expect(r.at(dx, y, dz)).toBe(water(0, true));
    }
    expect(r.at(2, 1, 0)).toBe(water(1));
    expect(r.at(8, 1, 0)).toBe(water(7));
    expect(r.at(9, 1, 0)).toBe(NO_FLUID);
    expect(r.at(-8, 1, 0)).toBe(water(7));
    expect(r.at(0, 1, -9)).toBe(NO_FLUID);
  });

  test('a 2-source infinite source: proto sources at (0, 0) and (2, 0) make (1, 0) a source, not falling', () => {
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE).setFluid(2, 1, 0, WATER_SOURCE);
    const r = settle(w);
    expect(r.at(1, 1, 0)).toBe(WATER_SOURCE);
    expect(r.at(1, 1, 1)).toBe(water(1));
  });

  test('a 3-source pool: an L of three sources makes the corner between them a source', () => {
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE).setFluid(1, 1, 0, WATER_SOURCE).setFluid(0, 1, 1, WATER_SOURCE);
    const r = settle(w);
    expect(r.at(1, 1, 1)).toBe(WATER_SOURCE);
    expect(r.at(-1, 1, 0)).toBe(water(1));
    expect(r.at(2, 1, 0)).toBe(water(1));
  });

  test('new sources from proto sources only: (0, 0), (2, 0), (0, 2) make (1, 0) and (0, 1) sources; (1, 1) stays flowing level 1', () => {
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE).setFluid(2, 1, 0, WATER_SOURCE).setFluid(0, 1, 2, WATER_SOURCE);
    const r = settle(w);
    expect(r.at(1, 1, 0)).toBe(WATER_SOURCE);
    expect(r.at(0, 1, 1)).toBe(WATER_SOURCE);
    expect(r.at(1, 1, 1)).toBe(water(1));
  });

  test('a voxel two feeders reach takes the lower level, whatever the runs behind them', () => {
    // Fed at level 2 along a corridor with a fall on the way (B at (−7, 4, 0): 7 blocks east on y 4, down the shaft at
    // x 0, 2 blocks east on y 1) and at level 3 from 3 blocks across (A at (5, 1, 0)).
    const w = rock();
    for (let x = 0; x <= 5; x++) w.setBlock(x, 1, 0, AIR);
    w.setBlock(0, 2, 0, AIR).setBlock(0, 3, 0, AIR);
    for (let x = -7; x <= 0; x++) w.setBlock(x, 4, 0, AIR);
    w.setFluid(-7, 4, 0, WATER_SOURCE).setFluid(5, 1, 0, WATER_SOURCE);
    const r = settle(w);
    expect(r.at(0, 4, 0)).toBe(water(7));
    expect(r.at(0, 1, 0)).toBe(water(0, true));
    expect(r.at(2, 1, 0)).toBe(water(2));
    expect(r.at(3, 1, 0)).toBe(water(2));
    // Without A the same voxel reads the same level.
    w.setFluid(5, 1, 0, NO_FLUID);
    const onlyB = settle(w);
    expect(onlyB.at(2, 1, 0)).toBe(water(2));
    expect(onlyB.at(3, 1, 0)).toBe(water(3));
  });

  test('no limit: down a staircase water and lava run to its end, at the levels of every step, and no byte has bit 6', () => {
    const rw = settle(staircase(WATER_SOURCE));
    expect(rw.at(1, 12, 0)).toBe(water(1));
    expect(rw.at(2, 12, 0)).toBe(water(2));
    expect(rw.at(2, 11, 0)).toBe(water(0, true));
    expect(rw.at(11, 7, 0)).toBe(water(1));
    expect(rw.at(12, 7, 0)).toBe(water(2));
    // Where the old limit of 12 blocks cut the stream (SP7f): it falls and runs on.
    expect(rw.at(12, 6, 0)).toBe(water(0, true));
    expect(rw.at(12, 6, 0)).toBe(24);
    expect(rw.at(13, 6, 0)).toBe(water(1));
    expect(rw.at(13, 6, 0)).toBe(17);
    expect(rw.at(27, -1, 0)).toBe(water(1));

    const rl = settle(staircase(LAVA_SOURCE));
    expect(rl.at(1, 12, 0)).toBe(lava(2));
    expect(rl.at(2, 12, 0)).toBe(lava(4));
    expect(rl.at(2, 11, 0)).toBe(lava(0, true));
    expect(rl.at(13, 6, 0)).toBe(lava(2));
    expect(rl.at(14, 6, 0)).toBe(lava(4));
    expect(rl.at(14, 5, 0)).toBe(lava(0, true));
    expect(rl.at(15, 5, 0)).toBe(lava(2));
    expect(rl.at(27, -1, 0)).toBe(lava(2));
    for (const r of [rw, rl]) for (const byte of r.set.values()) expect(byte & 64).toBe(0);
  });

  test('the nearest drop: a hole 3 east sends the flow east only; holes 3 east and 3 west, both', () => {
    const east = settle(plane().setBlock(3, 0, 0, AIR).setFluid(0, 1, 0, WATER_SOURCE));
    expect(east.at(1, 1, 0)).toBe(water(1));
    expect(east.at(2, 1, 0)).toBe(water(2));
    expect(east.at(3, 1, 0)).toBe(water(3));
    expect(east.at(3, 0, 0)).toBe(water(0, true));
    for (const [x, z] of [[-1, 0], [0, 1], [0, -1], [1, 1], [1, -1]] as const) expect(east.at(x, 1, z)).toBe(NO_FLUID);

    const both = settle(plane().setBlock(3, 0, 0, AIR).setBlock(-3, 0, 0, AIR).setFluid(0, 1, 0, WATER_SOURCE));
    expect(both.at(1, 1, 0)).toBe(water(1));
    expect(both.at(-1, 1, 0)).toBe(water(1));
    expect(both.at(-3, 0, 0)).toBe(water(0, true));
    expect(both.at(0, 1, 1)).toBe(NO_FLUID);
    expect(both.at(0, 1, -1)).toBe(NO_FLUID);
  });

  test("lava's reach: levels 2, 4, 6 at distances 1, 2, 3, nothing at 4", () => {
    const r = settle(plane().setFluid(0, 1, 0, LAVA_SOURCE));
    expect(r.at(1, 1, 0)).toBe(lava(2));
    expect(r.at(2, 1, 0)).toBe(lava(4));
    expect(r.at(3, 1, 0)).toBe(lava(6));
    expect(r.at(1, 1, -1)).toBe(lava(4));
    expect(r.at(4, 1, 0)).toBe(NO_FLUID);
    expect(r.at(2, 1, 2)).toBe(NO_FLUID);
    expect(r.set.size).toBe(24);
  });

  test('hold and displace on a synthetic modes table: the target keeps its state and takes the byte (passable)', () => {
    const modes = Uint8Array.from(FLUID_MODE);
    modes[COBBLESTONE] = FLUID_MODE_HOLD;
    modes[SANDSTONE] = FLUID_MODE_DISPLACE;
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE).setBlock(1, 1, 0, COBBLESTONE).setBlock(-1, 1, 0, SANDSTONE).setBlock(0, 1, 1, STONE);
    const r = settle(w, { modes });
    expect(r.at(1, 1, 0)).toBe(water(1));
    expect(r.at(-1, 1, 0)).toBe(water(1));
    expect(r.at(2, 1, 0)).toBe(water(2));
    expect(r.at(0, 1, 1)).toBe(NO_FLUID);
    expect(w.block(1, 1, 0)).toBe(COBBLESTONE);
    expect(w.block(-1, 1, 0)).toBe(SANDSTONE);
    // Under the registry's own table both are `block`.
    const d = settle(w);
    expect(d.at(1, 1, 0)).toBe(NO_FLUID);
    expect(d.at(-1, 1, 0)).toBe(NO_FLUID);
  });
});

describe('settleWindow: the two fixed points, the proto reads and the abyss (SP7a spec §4.1, D22)', () => {
  test('a water source and a lava source 4 apart: the voxels both reach are lava with bit 6; water never enters the lava source', () => {
    const r = settle(plane().setFluid(0, 1, 0, WATER_SOURCE).setFluid(4, 1, 0, LAVA_SOURCE));
    expect(r.at(1, 1, 0)).toBe(lava(6, false, true));
    expect(r.at(2, 1, 0)).toBe(lava(4, false, true));
    expect(r.at(3, 1, 0)).toBe(lava(2, false, true));
    expect(r.set.has('4,1,0')).toBe(false);
    expect(r.at(4, 1, 0)).toBe(LAVA_SOURCE);
    expect(r.set.has('0,1,0')).toBe(false);
    expect(r.at(-1, 1, 0)).toBe(water(1));
    expect(r.at(6, 1, 0)).toBe(lava(4));
  });

  test("a stream reaching a proto lake spreads over it: the lake's voxels stay sources, the stream's voxel over it flows", () => {
    const w = rock();
    for (let x = 0; x <= 8; x++) w.setBlock(x, 2, 0, AIR);
    for (let x = 3; x <= 8; x++) w.setFluid(x, 1, 0, WATER_SOURCE);
    w.setFluid(0, 2, 0, WATER_SOURCE);
    const r = settle(w);
    expect(r.at(2, 2, 0)).toBe(water(2));
    expect(r.at(3, 2, 0)).toBe(water(3));
    expect(r.at(4, 2, 0)).toBe(water(4));
    expect(r.at(7, 2, 0)).toBe(water(7));
    expect(r.at(8, 2, 0)).toBe(NO_FLUID);
    for (let x = 3; x <= 8; x++) expect(r.set.has(`${x},1,0`)).toBe(false);
  });

  test('a stream reaching a pool the settle made falls into it: that voxel becomes falling', () => {
    const w = rock();
    for (let x = 0; x <= 8; x++) w.setBlock(x, 2, 0, AIR);
    for (let x = 3; x <= 8; x++) w.setBlock(x, 1, 0, AIR);
    w.setFluid(0, 2, 0, WATER_SOURCE).setFluid(8, 1, 0, WATER_SOURCE);
    const r = settle(w);
    expect(r.at(3, 2, 0)).toBe(water(3));
    expect(r.at(3, 1, 0)).toBe(water(0, true));
    expect(r.at(4, 1, 0)).toBe(water(1));
    expect(r.at(4, 2, 0)).toBe(NO_FLUID);
    // Without the stream, the pool voxel holds the source's level 5.
    w.setFluid(0, 2, 0, NO_FLUID);
    expect(settle(w).at(3, 1, 0)).toBe(water(5));
  });

  test('a pool\'s shore spreads down a step 3 blocks away on its dry side: the search skips the pool\'s own sources (rulings R21)', () => {
    // A pool of proto sources 2 deep (y 0 and 1) at x −5 … −1, z −2 … 2; the plane at y 0 for x 0, 1, then a 1-block
    // step down: a pocket of air at y 0 over x 2 … 8, z −2 … 2.
    const w = plane();
    for (let x = -5; x <= -1; x++) for (let z = -2; z <= 2; z++) w.setFluid(x, 0, z, WATER_SOURCE).setFluid(x, 1, z, WATER_SOURCE);
    for (let x = 2; x <= 8; x++) for (let z = -2; z <= 2; z++) w.setBlock(x, 0, z, AIR);
    const r = settle(w);
    for (let z = -2; z <= 2; z++) {
      expect(r.at(0, 1, z)).toBe(water(1));
      expect(r.at(1, 1, z)).toBe(water(2));
      expect(r.at(2, 1, z)).toBe(water(3));
      // The water falls down the step and spreads over the pocket's floor as a landed fall.
      expect(r.at(2, 0, z)).toBe(water(0, true));
      expect(r.at(3, 0, z)).toBe(water(1));
    }
    // The pool's voxels stay its sources.
    for (let x = -5; x <= -1; x++) for (let z = -2; z <= 2; z++) expect(r.set.has(`${x},1,${z}`) || r.set.has(`${x},0,${z}`)).toBe(false);
  });

  test('a pool enclosed by solid spreads nothing, with a drop just beyond its rim (rulings R21)', () => {
    const w = plane();
    for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) w.setFluid(x, 1, z, WATER_SOURCE);
    for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) if (Math.abs(x) === 3 || Math.abs(z) === 3) w.setBlock(x, 1, z, STONE);
    w.setBlock(5, 0, 0, AIR);
    expect(settle(w).set.size).toBe(0);
  });

  /**
   * A stream into the abyss (rulings R23): in rock, a corridor at y 10 (x 0 … 2, z 0) with a source at (0, 10, 0), a
   * shaft of abyss air at x 3 (y 2 … 10) and an abyss chamber 2 high on the floor (x 3 … 8, y 2 … 3, z 0).
   */
  function intoAbyss(): World {
    const w = rock();
    for (let x = 0; x <= 2; x++) w.setBlock(x, 10, 0, AIR);
    for (let y = 2; y <= 10; y++) w.setBlock(3, y, 0, AIR).setCave(3, y, 0, ABYSS_CAVE);
    for (let x = 4; x <= 8; x++) for (let y = 2; y <= 3; y++) w.setBlock(x, y, 0, AIR).setCave(x, y, 0, ABYSS_CAVE);
    return w.setFluid(0, 10, 0, WATER_SOURCE);
  }

  test('the abyss is no stop (rulings R23): a stream reaching abyss air falls into it and spreads on its floor', () => {
    const r = settle(intoAbyss());
    expect(r.at(2, 10, 0)).toBe(water(2));
    // The stream's last voxel over the shaft flows on into it (before R23 the front stopped at (2, 10, 0)).
    expect(r.at(3, 10, 0)).toBe(water(3));
    for (let y = 2; y <= 9; y++) expect(r.at(3, y, 0), `y ${y}`).toBe(water(0, true));
    // The landed fall spreads over the chamber's floor as a source would: levels 1 … 5 at x 4 … 8.
    for (let x = 4; x <= 8; x++) expect(r.at(x, 2, 0), `x ${x}`).toBe(water(x - 3));
    for (let x = 4; x <= 8; x++) expect(r.at(x, 3, 0)).toBe(NO_FLUID);
    for (const byte of r.set.values()) expect(byte & 64).toBe(0);
  });

  test('a stream falling into the abyss onto its lava (rulings R23): it lands on the lava, and the voxels both reach are lava with bit 6', () => {
    // A proto lava source on the chamber's floor under the shaft, (3, 2, 0).
    const r = settle(intoAbyss().setFluid(3, 2, 0, LAVA_SOURCE));
    // The fall ends on the lava (`block` for water): (3, 3, 0) has landed and spreads east, where (4, 3, 0) has a drop.
    expect(r.at(3, 4, 0)).toBe(water(0, true));
    expect(r.at(3, 3, 0)).toBe(water(0, true));
    expect(r.at(4, 3, 0)).toBe(water(1));
    expect(r.at(3, 2, 0)).toBe(LAVA_SOURCE);
    expect(r.set.has('3,2,0')).toBe(false);
    // Lava spreads levels 2, 4, 6 at x 4 … 6 on the floor; water falls to (4, 2, 0) and spreads over the floor: x 4 … 6
    // are contacts (§4.1's merge: lava wins, bit 6), x 7 and 8 water alone.
    expect(r.at(4, 2, 0)).toBe(lava(2, false, true));
    expect(r.at(5, 2, 0)).toBe(lava(4, false, true));
    expect(r.at(6, 2, 0)).toBe(lava(6, false, true));
    expect(r.at(7, 2, 0)).toBe(water(3));
    expect(r.at(8, 2, 0)).toBe(water(4));
    // Without the stream, the lava alone: no bit 6.
    const l = settle(intoAbyss().setFluid(0, 10, 0, NO_FLUID).setFluid(3, 2, 0, LAVA_SOURCE));
    expect(l.at(4, 2, 0)).toBe(lava(2));
    expect(l.at(7, 2, 0)).toBe(NO_FLUID);
  });

  test('no seed is skipped for its distance from the box', () => {
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
    // The source's whole diamond (113 voxels), each popped at least once, whatever the box.
    for (const box of [[13, -16, 16, 16], [12, -16, 16, 16], [7, 7, 16, 16], [3, 3, 16, 16]]) {
      const r = settle(w, { box });
      expect(r.visits, `${box}`).toBeGreaterThanOrEqual(113);
      for (const key of r.set.keys()) {
        const [x, , z] = key.split(',').map(Number);
        expect(x! >= box[0]! && z! >= box[1]!).toBe(true);
      }
      expect(r.set.size, `${box}`).toBe(box[0] === 3 ? 3 : 0);
    }
    const l = plane().setFluid(0, 1, 0, LAVA_SOURCE);
    expect(settle(l, { box: [15, -16, 16, 16] }).visits).toBeGreaterThanOrEqual(25);
    // A source 27 blocks from the box's column reaches it.
    expect(settle(staircase(WATER_SOURCE), { box: [27, -16, 28, 16] }).calls).toEqual([`27,-1,0=${water(1)}`]);
  });
});

describe('settleWindow: the least fixed point, the visits and stop (SP7a spec §4.1, §4.2)', () => {
  test('order independence: 50 random pop orders on 8 random windows give byte-identical sinks', () => {
    const s = createSettleScratch(1 << 10);
    let flowing = 0;
    let contacts = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const w = randomWorld(seed);
      s.popOrder = 0;
      const ref = settle(w, { s });
      expect(ref.visits).toBeGreaterThan(0);
      for (const byte of ref.set.values()) {
        if ((byte & 7) !== 0 || (byte & 8) !== 0) flowing++;
        if ((byte & 64) !== 0) contacts++;
      }
      for (let order = 1; order <= 50; order++) {
        s.popOrder = seed * 1000 + order;
        const r = settle(w, { s });
        expect(r.calls).toEqual(ref.calls);
      }
    }
    expect(flowing).toBeGreaterThan(1000);
    expect(contacts).toBeGreaterThan(0);
  });

  test('the visits returned equal the pops: 1 for an enclosed source, 2 with one open neighbour', () => {
    const one = settle(rock().setBlock(0, 1, 0, AIR).setFluid(0, 1, 0, WATER_SOURCE));
    expect(one.visits).toBe(1);
    expect(one.set.size).toBe(0);
    const two = settle(rock().setBlock(1, 1, 0, AIR).setFluid(0, 1, 0, WATER_SOURCE));
    expect(two.visits).toBe(2);
    expect(two.calls).toEqual([`1,1,0=${water(1)}`]);
    const both = settle(rock().setBlock(1, 1, 0, AIR).setFluid(0, 1, 0, WATER_SOURCE).setBlock(5, 1, 0, AIR).setFluid(4, 1, 0, LAVA_SOURCE));
    expect(both.visits).toBe(4);
  });

  test('stop is polled once per 1,024 visits, from the first', () => {
    const w = randomWorld(3);
    let polls = 0;
    const r = settle(w, { stop: () => { polls++; return false; } });
    expect(r.visits).toBeGreaterThan(2048);
    expect(polls).toBe(Math.ceil(r.visits / 1024));
  });

  test('stop: true at the first poll, or at the second, returns −1 and the sink receives nothing', () => {
    const first = settle(plane().setFluid(0, 1, 0, WATER_SOURCE), { stop: () => true });
    expect(first.visits).toBe(-1);
    expect(first.set.size).toBe(0);
    let polls = 0;
    const second = settle(randomWorld(5), { stop: () => ++polls >= 2 });
    expect(second.visits).toBe(-1);
    expect(polls).toBe(2);
    expect(second.set.size).toBe(0);
  });

  test('the box does not change the result on the box: S1 far from it, falling onto S2\'s landing (review T3 Important 1)', () => {
    // S1 at (−7, 4, 0) runs 7 blocks east on y 4 and falls down the shaft at x 0 onto the landing L (0, 1, 0); S2, a
    // pocket source at (0, 1, 1), feeds L sideways; the lower corridor runs east on y 1 to x 15.
    const w = rock();
    for (let x = 0; x <= 15; x++) w.setBlock(x, 1, 0, AIR);
    w.setBlock(0, 2, 0, AIR).setBlock(0, 3, 0, AIR);
    for (let x = -7; x <= 0; x++) w.setBlock(x, 4, 0, AIR);
    w.setFluid(-7, 4, 0, WATER_SOURCE).setFluid(0, 1, 1, WATER_SOURCE);
    const full = settle(w);
    const boxed = settle(w, { box: [6, -16, 16, 16] });
    for (let x = 6; x <= 15; x++) for (let y = -4; y <= 13; y++) expect([x, y, boxed.at(x, y, 0)]).toEqual([x, y, full.at(x, y, 0)]);
  });

  test('the box does not change the result on the box: random windows, 4 boxes each (review T3 Important 1)', () => {
    let compared = 0;
    for (let seed = 21; seed <= 36; seed++) {
      const w = randomWorld(seed);
      const full = settle(w);
      for (const box of [[100, -40, 116, -24], [116, -40, 132, -24], [100, -24, 116, -8], [110, -30, 122, -18]]) {
        const boxed = settle(w, { box });
        for (const [key, byte] of full.set) {
          const [x, , z] = key.split(',').map(Number);
          if (x! < box[0]! || x! >= box[2]! || z! < box[1]! || z! >= box[3]!) continue;
          expect([key, boxed.set.get(key)]).toEqual([key, byte]);
          compared++;
        }
        for (const key of boxed.set.keys()) expect([key, full.set.has(key)]).toEqual([key, true]);
      }
    }
    expect(compared).toBeGreaterThan(1000);
  });

  test('a scratch is reused across windows and grows by doubling: the results equal a fresh scratch', () => {
    const small = createSettleScratch(16);
    for (let seed = 11; seed <= 13; seed++) {
      const w = randomWorld(seed);
      expect(settle(w, { s: small }).calls).toEqual(settle(w).calls);
    }
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
    expect(settle(w, { s: small }).calls).toEqual(settle(w).calls);
  });

  test('the packed keys need a square window with W at most 2,364: anything else throws (review T3 minor 1)', () => {
    const run = (x1: number, z1: number) => () => settleWindow({ x0: 0, z0: 0, x1, z1, block: () => STONE, fluid: () => NO_FLUID, cave: () => 0 },
      new Int32Array(0), 0, Int32Array.from([0, 0, 1, 1]), { set() {} }, createSettleScratch(16), () => false);
    expect(run(32, 48)).toThrow(/square/);
    expect(run(48, 32)).toThrow(/square/);
    expect(run(2365, 2365)).toThrow(/square/);
    expect(run(2364, 2364)()).toBe(0);
  });
});

/** About a third of `w`'s proto fluid voxels, drawn with `seed`, as springs (ascending, as `findSprings` gives them). */
function someSprings(w: World, seed: number): Int32Array {
  const rng = new Xoshiro128(seed);
  return w.seeds().filter(() => rng.nextInt(3) === 0);
}

/** `key`'s voxel of `w` as `x,y,z`. */
function voxelOf(w: World, key: number): string {
  return `${w.x0 + (key % w.W)},${MIN_Y + Math.floor(key / (w.W * w.W))},${w.z0 + (Math.floor(key / w.W) % w.W)}`;
}

describe('settleWindow: the two phases, spring seeds withheld then added (SP7b spec §3.3, D17)', () => {
  test('8 random windows × 50 pop orders, a random third of the proto sources springs: the two-phase sink equals the one-phase sink byte for byte, and the flow sink is order-free', () => {
    const s = createSettleScratch(1 << 10);
    let flows = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const w = randomWorld(seed);
      const springs = someSprings(w, 500 + seed);
      expect(springs.length).toBeGreaterThan(0);
      s.popOrder = 0;
      const ref = settle(w, { s });
      const two = settle(w, { s, springs });
      expect(two.calls).toEqual(ref.calls);
      flows += two.flow.length;
      for (let order = 1; order <= 50; order++) {
        s.popOrder = seed * 1000 + order;
        const r = settle(w, { s, springs });
        expect(r.calls).toEqual(ref.calls);
        expect(r.flow).toEqual(two.flow);
      }
    }
    expect(flows).toBeGreaterThan(500);
  });

  test("flow's set equals (the run with every seed) minus (the run with the springs removed from the seeds), by final type, in packed order; no spring key in it (rulings P15)", () => {
    let flows = 0;
    let lavaContacts = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const w = randomWorld(seed);
      const springs = someSprings(w, 500 + seed);
      const springSet = new Set(springs);
      const full = settle(w);
      const noSprings = settle(w, { seeds: w.seeds().filter((key) => !springSet.has(key)) });
      const two = settle(w, { springs });
      expect(two.calls).toEqual(full.calls);
      // y, then z, then x ascending is the packed order.
      const expected: string[] = [];
      for (let y = w.yLo; y < w.yLo + w.H; y++) {
        for (let z = w.z0; z < w.z1; z++) {
          for (let x = w.x0; x < w.x1; x++) {
            const t = fluidType(full.at(x, y, z));
            if (t === 0 || t === fluidType(noSprings.at(x, y, z)) || springSet.has(w.key(x, y, z))) continue;
            expected.push(`${x},${y},${z}=${t}`);
            if (t === FLUID_LAVA && (full.at(x, y, z) & 64) !== 0) lavaContacts++;
          }
        }
      }
      expect(two.flow).toEqual(expected);
      for (const key of springs) expect(two.flow.some((f) => f.startsWith(`${voxelOf(w, key)}=`))).toBe(false);
      flows += expected.length;
    }
    expect(flows).toBeGreaterThan(500);
    expect(lavaContacts).toBeGreaterThan(0);
  });

  test("a spring above a proto lake: the lake's voxels and the spill the lake makes alone are not in flow, the stream above the lake is", () => {
    // In rock: a corridor at y 2 (x 0 … 8, z 0) with the spring at (0, 2, 0); a lake of proto water under it at y 1
    // (x 3 … 8), spilling east into a channel at y 1 (x 9 … 14). The seeds are the in-column ones only (the spring and
    // the lake's edge (8, 1, 0)). The lake's (5, 1, 0) holds a proto flowing byte, so the stream's fall offers into it:
    // that interior voxel, no seed and not reached in phase 1, is first touched in phase 2 (standing as it is made).
    const w = rock();
    for (let x = 0; x <= 8; x++) w.setBlock(x, 2, 0, AIR);
    for (let x = 3; x <= 8; x++) w.setFluid(x, 1, 0, x === 5 ? water(1) : WATER_SOURCE);
    for (let x = 9; x <= 14; x++) w.setBlock(x, 1, 0, AIR);
    w.setFluid(0, 2, 0, WATER_SOURCE);
    const seeds = Int32Array.of(w.key(0, 2, 0), w.key(8, 1, 0));
    const one = settle(w, { seeds });
    const two = settle(w, { seeds, springs: Int32Array.of(w.key(0, 2, 0)) });
    expect(two.calls).toEqual(one.calls);
    // Without the spring nothing touches (5, 1, 0); with it, the settle reads that proto voxel as a source.
    expect(settle(w, { seeds: seeds.subarray(1) }).set.has('5,1,0')).toBe(false);
    expect(two.at(5, 1, 0)).toBe(WATER_SOURCE);
    // The lake spills alone (levels 1 … 6 along the channel); the stream runs over the lake at levels 1 … 7.
    for (let x = 9; x <= 14; x++) expect(two.at(x, 1, 0)).toBe(water(x - 8));
    for (let x = 1; x <= 7; x++) expect(two.at(x, 2, 0)).toBe(water(x));
    expect(two.at(8, 2, 0)).toBe(NO_FLUID);
    expect(two.flow).toEqual([1, 2, 3, 4, 5, 6, 7].map((x) => `${x},2,0=${FLUID_WATER}`));
  });

  test('a stop inside phase 2, or in phase 1, returns −1 and neither sink receives anything', () => {
    // Every seed but the first is a spring, so phase 1 pops fewer than 1,024 times and the second poll falls in phase 2.
    const w = randomWorld(5);
    const seeds = w.seeds();
    const springs = seeds.subarray(1);
    expect(settle(w, { seeds: seeds.subarray(0, 1) }).visits).toBeGreaterThan(0);
    expect(settle(w, { seeds: seeds.subarray(0, 1) }).visits).toBeLessThan(1024);
    expect(settle(w, { springs }).visits).toBeGreaterThan(1024);
    let polls = 0;
    const second = settle(w, { springs, stop: () => ++polls >= 2 });
    expect(second.visits).toBe(-1);
    expect(polls).toBe(2);
    expect(second.set.size).toBe(0);
    expect(second.flow).toEqual([]);
    const first = settle(w, { springs, stop: () => true });
    expect(first.visits).toBe(-1);
    expect(first.set.size).toBe(0);
    expect(first.flow).toEqual([]);
  });

  test('`springs` null: the one-phase path, its visits pinned (SP7f: one value per voxel, no seed skipped)', () => {
    const visits: number[] = [];
    for (let seed = 1; seed <= 8; seed++) {
      const w = randomWorld(seed);
      const seeds = w.seeds();
      const box = Int32Array.of(w.x0, w.z0, w.x1, w.z1);
      const flow = { flow() { throw new Error('flow called with springs null'); } };
      const v = settleWindow(w, seeds, seeds.length, box, { set() {} }, createSettleScratch(), () => false, FLUID_MODE, null, 0, flow);
      expect(settle(w).visits).toBe(v);
      visits.push(v);
    }
    expect(visits).toEqual([2253, 2032, 2306, 1540, 1574, 2225, 1455, 2401]);
  });
});

describe('settleWindow: the window\'s edge, never guessed (SP7f spec §6.3)', () => {
  /** A source 4 blocks from the window's east edge (x 16) on a plane: only the voxels outside say where it goes. */
  const nearEdge = (): World => plane().setFluid(12, 1, 0, WATER_SOURCE);
  /** A plane (y ≤ 0) outside the window too, with a hole under (16, 1, 0) when `hole`; `reads` counts the voxels asked. */
  const planeFar = (hole: boolean): SettleFar & { reads: number } => ({
    reads: 0,
    solid(x, y, z) { this.reads++; return y <= 0 && !(hole && x === 16 && y === 0 && z === 0); },
    fluid: () => NO_FLUID,
  });
  /** The box the water of `nearEdge` stays out of, whatever lies outside (7 blocks from x 12), and one it may reach. */
  const CLEAR = [-16, -16, 5, 16];
  const REACHED = [5, -16, 16, 16];

  test('a box no uncertain offer reaches: the first run stands and nothing outside is read', () => {
    const far = planeFar(true);
    const r = settle(nearEdge(), { box: CLEAR, far });
    expect([r.set.size, far.reads, r.s.farReads, r.s.endedOn]).toEqual([0, 0, 0, 'unknown']);
  });

  test('a box one reaches: settled again from what lies outside, each voxel read once', () => {
    const hole = planeFar(true);
    const east = settle(nearEdge(), { box: REACHED, far: hole });
    // The drop 4 east: the source's water goes that way alone.
    expect([...east.set.keys()]).toEqual(['13,1,0', '14,1,0', '15,1,0']);
    expect(east.s.farReads).toBeGreaterThan(0);
    expect(hole.reads).toBe(east.s.farReads);
    expect(typeof east.s.endedOn).toBe('object');

    // With no hole it spreads as the plane's diamond, and no offer lands outside (its key would be another voxel's).
    const flat = settle(nearEdge(), { box: REACHED, far: planeFar(false) });
    const rockOutside = settle(nearEdge(), { box: REACHED });
    expect(flat.calls).toEqual(rockOutside.calls);
    expect(flat.at(5, 1, 0)).toBe(water(7));
    expect([rockOutside.s.farReads, rockOutside.s.endedOn]).toEqual([0, 'rock']);
  });

  test('stop is polled on one count over the three steps: true at any poll, one in the last step among them, writes nothing', () => {
    // A sheet of sources high over the plane's west makes each run pass 1,024 visits.
    const w = nearEdge();
    for (let x = -16; x < -2; x++) for (let z = -16; z < 0; z++) w.setFluid(x, 18, z, WATER_SOURCE);
    const s = createSettleScratch();
    const inStep3: boolean[] = [];
    const whole = settle(w, { far: planeFar(true), s, stop: () => { inStep3.push(s.farReads > 0); return false; } });
    expect(inStep3.length).toBe(Math.ceil(whole.visits / 1024));
    expect(inStep3[0]).toBe(false);
    expect(inStep3.filter(Boolean).length, 'polls once the last step reads outside').toBeGreaterThan(0);
    for (let k = 1; k <= inStep3.length; k++) {
      let n = 0;
      const r = settle(w, { far: planeFar(true), s, stop: () => ++n === k });
      expect([k, r.visits, r.calls.length]).toEqual([k, -1, 0]);
    }
    expect(settle(w, { far: planeFar(true), s }).calls, 'the scratch serves again after the stops').toEqual(whole.calls);
  });
});

describe('seedSectionsOf: aux B\'s seed sections (SP7a spec §1.7; rulings P17)', () => {
  /** T's column arrays (index ((y + 64)·16 + lz)·16 + lx): solid below `ground`, air above, no fluid. */
  const column = (ground: number): { solid: Uint8Array; fluid: Uint8Array; j: (lx: number, y: number, lz: number) => number } => {
    const solid = new Uint8Array(98304);
    const j = (lx: number, y: number, lz: number): number => (((y + 64) << 4) | lz) << 4 | lx;
    for (let y = -64; y < ground; y++) for (let i = 0; i < 256; i++) solid[j(i & 15, y, i >> 4)] = 1;
    return { solid, fluid: new Uint8Array(98304), j };
  };

  test('an all-water ocean section with no dry neighbour: unset (the air above is not read)', () => {
    const c = column(0);
    // Water fills y 0 … 31 (sections 4 and 5) over the stone; above it is air, below it stone.
    for (let y = 0; y < 32; y++) for (let i = 0; i < 256; i++) c.fluid[c.j(i & 15, y, i >> 4)] = WATER_SOURCE;
    expect(seedSectionsOf(c.solid, c.fluid)).toBe(0);
  });

  test('a sky-open water voxel beside dry air in the column: its section set', () => {
    const c = column(0);
    c.fluid[c.j(3, 10, 3)] = WATER_SOURCE;
    // (4, 10, 3) is dry air beside it; y 10 lies in section (10 + 64) >> 4 = 4.
    expect(seedSectionsOf(c.solid, c.fluid)).toBe(1 << 4);
  });

  test('a source in a rock face over open air: its section set', () => {
    const c = column(320);
    // A shaft of air at (5, 80 … 99, 5) under a source at (5, 100, 5), all else rock.
    for (let y = 80; y <= 100; y++) c.solid[c.j(5, y, 5)] = 0;
    c.fluid[c.j(5, 100, 5)] = WATER_SOURCE;
    expect(seedSectionsOf(c.solid, c.fluid)).toBe(1 << ((100 + 64) >> 4));
    // Sealed below as well, it seeds nothing.
    c.solid[c.j(5, 99, 5)] = 1;
    expect(seedSectionsOf(c.solid, c.fluid)).toBe(0);
  });

  test('other sizes throw', () => {
    expect(() => seedSectionsOf(new Uint8Array(10), new Uint8Array(98304))).toThrow(RangeError);
  });
});

describe('randomProtoWorld({ lava: false }) (the SP7c plan, Task 11)', () => {
  test('the default window with its lava voxels cleared, every other voxel unchanged', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const d = randomWorld(seed);
      const q = randomWorld(seed, { lava: false });
      let lava = 0;
      for (let i = 0; i < d.fluids.length; i++) {
        if (fluidType(d.fluids[i]!) === FLUID_LAVA) {
          lava++;
          expect(q.fluids[i]).toBe(NO_FLUID);
          expect(q.blocks[i]).toBe(AIR);
        } else {
          expect(q.fluids[i]).toBe(d.fluids[i]);
          expect(q.blocks[i]).toBe(d.blocks[i]);
        }
        expect(q.caves[i]).toBe(d.caves[i]);
      }
      expect(lava).toBeGreaterThan(0);
    }
  });
});

describe('randomProtoWorld({ water: false }) (SP7e spec §9.3)', () => {
  test('the default window with its water voxels cleared, every other voxel unchanged', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const d = randomWorld(seed);
      const q = randomWorld(seed, { water: false });
      const seen = { water: 0, lava: 0, differ: 0 };
      for (let i = 0; i < d.fluids.length; i++) {
        const type = fluidType(d.fluids[i]!);
        if (type === FLUID_WATER) seen.water++;
        if (type === FLUID_LAVA) seen.lava++;
        const fluid = type === FLUID_WATER ? NO_FLUID : d.fluids[i];
        if (q.fluids[i] !== fluid || q.blocks[i] !== d.blocks[i] || q.caves[i] !== d.caves[i]) seen.differ++;
        if (type === FLUID_WATER && q.blocks[i] !== AIR) seen.differ++;
      }
      expect(seen.differ, `window ${seed}`).toBe(0);
      expect(Math.min(seen.water, seen.lava), `window ${seed}`).toBeGreaterThan(0);
    }
  });
});
