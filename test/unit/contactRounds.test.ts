/**
 * The settle's contact rounds (SP8b1 spec §4.8; the SP8b1 plan, Task 10a): `settleWindow` with `contacts` turns every
 * voxel where water meets lava to rock and settles again with that rock solid, until nothing touches. By hand cases, and
 * against `byHand`, the same rounds written plainly over whole windows with the settle alone.
 */
import { describe, expect, test } from 'vitest';
import {
  createSettleContacts, createSettleScratch, settleWindow, type SettleContacts, type SettleFar, type SettleSource,
} from '../../src/gen/fluids/settle';
import { Xoshiro128 } from '../../src/core/rng';
import { FLUID_LAVA, FLUID_WATER, fluidType, fluidUnsettled, LAVA_SOURCE, NO_FLUID, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, COBBLESTONE, FLUID_MODE, OBSIDIAN, STONE } from '../../src/world/blocks/index';
import { ProtoWorld, randomProtoWorld } from '../harness/protoWorld';

const box = () => new ProtoWorld(-8, -8, 16, 0, 8, () => STONE);
const rocked = (w: ProtoWorld, c: Pick<SettleContacts, 'rocks'>): SettleSource => ({
  x0: w.x0, z0: w.z0, x1: w.x1, z1: w.z1,
  block: (x, y, z) => c.rocks.get(w.key(x, y, z)) ?? w.block(x, y, z),
  fluid: (x, y, z) => w.fluid(x, y, z), cave: (x, y, z) => w.cave(x, y, z),
});
const whole = (w: ProtoWorld): Int32Array => Int32Array.of(w.x0, w.z0, w.x1, w.z1);

/** `run`'s and `byHand`'s scratches, kept between calls as a worker keeps its own. */
const RUN_SCRATCH = createSettleScratch();
const HAND_SCRATCH = createSettleScratch();

function run(w: ProtoWorld, o: { preset?: number[]; seeds?: Int32Array; springs?: Int32Array | null; popOrder?: number; stop?: () => boolean } = {}) {
  const c = createSettleContacts(); c.preset.push(...(o.preset ?? []));
  const s = RUN_SCRATCH; s.popOrder = o.popOrder ?? 0;
  const set = new Map<number, number>(); const flow = new Map<number, number>(); const seeds = o.seeds ?? w.seeds();
  const springs = o.springs ?? null;
  const visits = settleWindow(rocked(w, c), seeds, seeds.length, whole(w),
    { set: (x, y, z, b) => { set.set(w.key(x, y, z), b); } }, s, o.stop ?? (() => false), FLUID_MODE,
    springs, springs?.length ?? 0, { flow: (x, y, z, type) => { flow.set(w.key(x, y, z), type); } }, null, c);
  return { c, set, flow, visits };
}

/** A map's entries in key order. */
const sorted = (m: ReadonlyMap<number, number>): [number, number][] => [...m].sort((a, b) => a[0] - b[0]);

/** The key of `w`'s first stored voxel: a dense array over the band is indexed by key less this. */
const baseOf = (w: ProtoWorld): number => w.key(w.x0, w.yLo, w.z0);

/**
 * The contact rule (§4.8's table) over every voxel of `w`, `bytes` holding the band's fluid bytes (index `key − baseOf`)
 * and a voxel outside the window reading dry: the voxels that turn, key → state.
 */
function touching(w: ProtoWorld, bytes: Uint8Array): Map<number, number> {
  const base = baseOf(w);
  const typeAt = (x: number, y: number, z: number): number =>
    x < w.x0 || x >= w.x1 || z < w.z0 || z >= w.z1 || y < w.yLo || y >= w.yLo + w.H ? 0 : fluidType(bytes[w.key(x, y, z) - base]!);
  const isWater = (x: number, y: number, z: number): boolean => typeAt(x, y, z) === FLUID_WATER;
  const isLava = (x: number, y: number, z: number): boolean => typeAt(x, y, z) === FLUID_LAVA;
  const turns = (x: number, y: number, z: number): boolean => isLava(x, y, z)
    && (isWater(x, y + 1, z) || isWater(x - 1, y, z) || isWater(x + 1, y, z) || isWater(x, y, z - 1) || isWater(x, y, z + 1));
  const out = new Map<number, number>();
  for (let i = 0; i < bytes.length; i++) {
    if (bytes[i] === NO_FLUID) continue;
    const x = w.x0 + (i % w.W), y = w.yLo + Math.floor(i / (w.W * w.W)), z = w.z0 + (Math.floor(i / w.W) % w.W);
    if (turns(x, y, z)) out.set(base + i, bytes[i] === LAVA_SOURCE ? OBSIDIAN : COBBLESTONE);
    else if (isWater(x, y, z) && isLava(x, y + 1, z) && !turns(x, y + 1, z)) out.set(base + i, STONE);
  }
  return out;
}

/** The pairs that touch in the protos, as a preset: key, state, key, state, … (`fluids` is in key order from the band's base). */
const presetOf = (w: ProtoWorld): number[] => [...touching(w, w.fluids)].flat();

/**
 * The rounds by hand: the settle alone, then the rule over the whole window, until no voxel turns; the last one's sinks. With
 * `far` each settle reads it whenever any voxel of the window hangs on it, for its box is the window.
 */
function byHand(
  w: ProtoWorld, preset: readonly number[], springs: Int32Array | null = null, far: SettleFar | null = null, seeds: Int32Array = w.seeds(),
): { rocks: Map<number, number>; bytes: Map<number, number>; flow: Map<number, number>; rounds: number } {
  const rocks = new Map<number, number>();
  for (let i = 0; i < preset.length; i += 2) rocks.set(preset[i]!, preset[i + 1]!);
  const s = HAND_SCRATCH;
  const base = baseOf(w);
  for (let rounds = 1; ; rounds++) {
    const bytes = new Map<number, number>();
    const flow = new Map<number, number>();
    settleWindow(rocked(w, { rocks }), seeds, seeds.length, whole(w), { set: (x, y, z, b) => { bytes.set(w.key(x, y, z), b); } },
      s, () => false, FLUID_MODE, springs, springs?.length ?? 0, { flow: (x, y, z, type) => { flow.set(w.key(x, y, z), type); } }, far, null);
    const merged = w.fluids.slice();
    for (const [key, byte] of bytes) merged[key - base] = byte;
    for (const key of rocks.keys()) merged[key - base] = NO_FLUID;
    const found = touching(w, merged);
    if (found.size === 0) return { rocks, bytes, flow, rounds };
    for (const [key, state] of found) rocks.set(key, state);
  }
}

describe('settleWindow with contacts: by hand (SP8b1 §4.8)', () => {
  test('water falls on a lava source: obsidian, in 2 rounds', () => {
    const w = box().setFluid(0, 2, 0, LAVA_SOURCE).setBlock(0, 3, 0, AIR).setFluid(0, 4, 0, WATER_SOURCE);
    const { c } = run(w);
    expect(sorted(c.rocks)).toEqual([[w.key(0, 2, 0), OBSIDIAN]]);
    expect(c.rounds).toBe(2);
  });

  test('flows meet: the lava beside the water source turns to cobblestone, the lava behind it stays', () => {
    const w = box().setFluid(0, 2, 0, LAVA_SOURCE).setBlock(1, 2, 0, AIR).setBlock(2, 2, 0, AIR).setFluid(3, 2, 0, WATER_SOURCE);
    const { c, set } = run(w);
    expect(sorted(c.rocks)).toEqual([[w.key(2, 2, 0), COBBLESTONE]]);
    expect(set.get(w.key(1, 2, 0))).toBe(packFluid(FLUID_LAVA, 2));
    expect(set.has(w.key(2, 2, 0))).toBe(false);
  });

  test('lava falls on water: the water below turns to stone', () => {
    const w = box().setFluid(0, 2, 0, WATER_SOURCE).setBlock(0, 3, 0, AIR).setFluid(0, 4, 0, LAVA_SOURCE);
    expect(sorted(run(w).c.rocks)).toEqual([[w.key(0, 2, 0), STONE]]);
  });

  test('lava that turns leaves the water below it: with water beside it, the lava alone turns', () => {
    const w = box().setFluid(0, 2, 0, WATER_SOURCE).setBlock(0, 3, 0, AIR).setFluid(0, 4, 0, LAVA_SOURCE).setFluid(1, 3, 0, WATER_SOURCE);
    expect(sorted(run(w).c.rocks)).toEqual([[w.key(0, 3, 0), COBBLESTONE]]);
  });

  test('a preset pair that no seed reaches is laid, in 1 round and no visit', () => {
    const w = box().setFluid(0, 2, 0, LAVA_SOURCE).setFluid(1, 2, 0, WATER_SOURCE);
    const { c, visits } = run(w, { preset: [w.key(0, 2, 0), OBSIDIAN], seeds: new Int32Array(0) });
    expect(sorted(c.rocks)).toEqual([[w.key(0, 2, 0), OBSIDIAN]]);
    expect(c.rounds).toBe(1);
    expect(visits).toBe(0);
  });

  test('a flow that meets fluid the settle never goes to (no seed, as a still lake\'s): each side of the pair is found from the other', () => {
    const onLava = box().setFluid(0, 2, 0, LAVA_SOURCE).setBlock(0, 3, 0, AIR).setFluid(0, 4, 0, WATER_SOURCE);
    expect(sorted(run(onLava, { seeds: Int32Array.of(onLava.key(0, 4, 0)) }).c.rocks)).toEqual([[onLava.key(0, 2, 0), OBSIDIAN]]);
    const onWater = box().setFluid(0, 2, 0, WATER_SOURCE).setBlock(0, 3, 0, AIR).setFluid(0, 4, 0, LAVA_SOURCE);
    expect(sorted(run(onWater, { seeds: Int32Array.of(onWater.key(0, 4, 0)) }).c.rocks)).toEqual([[onWater.key(0, 2, 0), STONE]]);
  });

  test('the corridor: the preset rock is laid before the first settle, so its lava never runs and no other rock forms', () => {
    const w = box().setFluid(4, 2, 0, WATER_SOURCE).setFluid(3, 2, 0, LAVA_SOURCE).setFluid(-1, 2, 0, WATER_SOURCE);
    for (let x = 0; x <= 2; x++) w.setBlock(x, 2, 0, AIR);
    const { c, set } = run(w, { preset: [w.key(3, 2, 0), OBSIDIAN] });
    expect(sorted(c.rocks)).toEqual([[w.key(3, 2, 0), OBSIDIAN]]);
    for (let x = 0; x <= 2; x++) expect(fluidType(set.get(w.key(x, 2, 0)) ?? NO_FLUID), `x ${x}`).toBe(FLUID_WATER);
    expect(c.rounds).toBe(1);
  });
});

describe('settleWindow with contacts against the rounds by hand', () => {
  test('300 random windows, 3 pop orders each, the pairs of the protos as preset in half of them and one or two springs in half: the same rocks, rounds and sinks, and no contact left', () => {
    let rocks = 0;
    let flows = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const w = randomProtoWorld(seed);
      const preset = seed % 2 === 0 ? presetOf(w) : [];
      const rng = new Xoshiro128(seed + 5000);
      const seeds = w.seeds();
      const springs = seed % 4 < 2 ? null
        : Int32Array.from(new Set(Array.from({ length: 1 + rng.nextInt(2) }, () => seeds[rng.nextInt(seeds.length)]!))).sort();
      const hand = byHand(w, preset, springs);
      rocks += hand.rocks.size;
      flows += hand.flow.size;
      const handRocks = sorted(hand.rocks).join(' ');
      const handBytes = sorted(hand.bytes).join(' ');
      const handFlow = sorted(hand.flow).join(' ');
      for (const popOrder of [0, seed * 1000 + 1, seed * 1000 + 2]) {
        const { c, set, flow } = run(w, { preset, springs, popOrder });
        const at = `seed ${seed}, pop order ${popOrder}`;
        expect(sorted(c.rocks).join(' '), at).toBe(handRocks);
        expect(c.rounds, at).toBe(hand.rounds);
        expect(sorted(set).join(' '), at).toBe(handBytes);
        expect(sorted(flow).join(' '), at).toBe(handFlow);
        for (const byte of set.values()) if (fluidUnsettled(byte)) throw new Error(`${at}: a byte with bit 6`);
      }
    }
    expect(flows).toBeGreaterThan(1000);
    expect(rocks).toBeGreaterThan(100);
  });

  test('100 random windows with still fluid left out of the seeds, as D leaves it: with every pair of the protos as preset the rocks, rounds and sink are those by hand; without it a pair may stay', () => {
    let left = 0;
    let missed = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const w = randomProtoWorld(seed);
      const rng = new Xoshiro128(seed + 9000);
      // Pairs that touch, side by side or one on the other, most of them walled in.
      for (let i = 0; i < 12; i++) {
        const [x, y, z] = [w.x0 + rng.nextInt(w.W - 1), 1 + rng.nextInt(30), w.z0 + rng.nextInt(w.W)];
        const up = rng.nextInt(2);
        const lavaFirst = rng.nextInt(2) === 0;
        w.setFluid(x, y, z, lavaFirst ? LAVA_SOURCE : WATER_SOURCE).setFluid(x + 1 - up, y + up, z, lavaFirst ? WATER_SOURCE : LAVA_SOURCE);
      }
      // D's seeds: a fluid voxel with a dry open one below or beside it.
      const dry = (x: number, y: number, z: number): boolean =>
        x >= w.x0 && x < w.x1 && z >= w.z0 && z < w.z1 && w.block(x, y, z) === AIR && w.fluid(x, y, z) === NO_FLUID;
      const seeds = w.seeds().filter((key) => {
        const [x, y, z] = [w.x0 + (key % w.W), Math.floor(key / (w.W * w.W)) - 64, w.z0 + (Math.floor(key / w.W) % w.W)];
        return dry(x, y - 1, z) || dry(x + 1, y, z) || dry(x - 1, y, z) || dry(x, y, z + 1) || dry(x, y, z - 1);
      });
      left += w.seeds().length - seeds.length;
      const preset = presetOf(w);
      const hand = byHand(w, preset, null, null, seeds);
      const { c, set } = run(w, { preset, seeds });
      expect(sorted(c.rocks).join(' '), `seed ${seed}`).toBe(sorted(hand.rocks).join(' '));
      expect(c.rounds, `seed ${seed}`).toBe(hand.rounds);
      expect(sorted(set).join(' '), `seed ${seed}`).toBe(sorted(hand.bytes).join(' '));
      if (run(w, { seeds }).c.rocks.size < byHand(w, [], null, null, seeds).rocks.size) missed++;
    }
    expect(left, 'still fluid left out').toBeGreaterThan(100);
    expect(missed, 'windows where a preset that is missing leaves a pair').toBeGreaterThan(10);
  });

  test('150 random windows with holes and sources outside, a third of the seeds springs in most: the rock and rounds of the whole window, and both sinks in its middle, are those of rounds that read what lies outside', () => {
    let reads = 0;
    let flows = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const w = randomProtoWorld(seed);
      const hash = (x: number, y: number, z: number): number => new Xoshiro128(((y * 64 + (z + 60)) * 64 + (x - 90)) * 256 + seed).nextInt(1 << 20);
      // Outside: rock with holes, some of them with a source.
      const far: SettleFar = {
        solid: (x, y, z) => y < 1 || hash(x, y, z) % (2 + (seed % 8)) !== 0,
        fluid: (x, y, z) => [WATER_SOURCE, LAVA_SOURCE][hash(z, x, y) % 14] ?? NO_FLUID,
      };
      const seeds = w.seeds();
      const rng = new Xoshiro128(seed + 5000);
      const springs = seed % 4 === 0 ? null : seeds.filter(() => rng.nextInt(3) === 0);
      const hand = byHand(w, [], springs, far);
      const middle = Int32Array.of(w.x0 + 5, w.z0 + 5, w.x1 - 5, w.z1 - 5);
      const inside = (key: number): boolean => {
        const x = w.x0 + (key % w.W), z = w.z0 + (Math.floor(key / w.W) % w.W);
        return x >= middle[0]! && x < middle[2]! && z >= middle[1]! && z < middle[3]!;
      };
      const c = createSettleContacts();
      const set = new Map<number, number>();
      const flow = new Map<number, number>();
      RUN_SCRATCH.popOrder = 0;
      settleWindow(rocked(w, c), seeds, seeds.length, middle, { set: (x, y, z, b) => { set.set(w.key(x, y, z), b); } }, RUN_SCRATCH,
        () => false, FLUID_MODE, springs, springs?.length ?? 0, { flow: (x, y, z, type) => { flow.set(w.key(x, y, z), type); } }, far, c);
      const at = `seed ${seed}`;
      expect(sorted(c.rocks).join(' '), at).toBe(sorted(hand.rocks).join(' '));
      expect(c.rounds, at).toBe(hand.rounds);
      expect(sorted(set).join(' '), at).toBe(sorted(hand.bytes).filter(([key]) => inside(key)).join(' '));
      expect(sorted(flow).join(' '), at).toBe(sorted(hand.flow).filter(([key]) => inside(key)).join(' '));
      if (RUN_SCRATCH.farReads > 0) reads++;
      flows += flow.size;
    }
    expect(reads).toBeGreaterThan(20);
    expect(flows).toBeGreaterThan(100);
  });
});

describe('settleWindow with contacts: the guards', () => {
  test('`contacts` null: the visits and the sink\'s calls, in order, are those of a call without it (20 random windows)', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const w = randomProtoWorld(seed);
      const seeds = w.seeds();
      const calls: [string[], string[]] = [[], []];
      const sink = (i: 0 | 1) => ({ set: (x: number, y: number, z: number, b: number) => { calls[i].push(`${x},${y},${z}=${b}`); } });
      const without = settleWindow(w, seeds, seeds.length, whole(w), sink(0), createSettleScratch(), () => false);
      const withNull = settleWindow(w, seeds, seeds.length, whole(w), sink(1), createSettleScratch(), () => false,
        FLUID_MODE, null, 0, null, null, null);
      expect(withNull, `seed ${seed}`).toBe(without);
      expect(calls[1], `seed ${seed}`).toEqual(calls[0]);
      expect(calls[0].length, `seed ${seed}`).toBeGreaterThan(0);
    }
  });

  test('a caller whose `block` does not answer the rock: a round that finds no new rock is the last', () => {
    const w = box().setFluid(0, 2, 0, LAVA_SOURCE).setBlock(0, 3, 0, AIR).setFluid(0, 4, 0, WATER_SOURCE);
    const c = createSettleContacts();
    const seeds = w.seeds();
    let polls = 0;
    const visits = settleWindow(w, seeds, seeds.length, whole(w), { set: () => {} }, createSettleScratch(), () => ++polls > 100,
      FLUID_MODE, null, 0, null, null, c);
    expect(visits, 'ended before the stop').toBeGreaterThan(0);
    expect(sorted(c.rocks)).toEqual([[w.key(0, 2, 0), OBSIDIAN]]);
    expect(c.rounds).toBe(2);
  });

  test('a stop at any poll, one after the first round among them, returns −1 and the sink receives nothing', () => {
    const w = randomProtoWorld(1);
    // The polls of the first round alone: the settle without contacts.
    let first = 0;
    const seeds = w.seeds();
    settleWindow(w, seeds, seeds.length, whole(w), { set: () => {} }, createSettleScratch(), () => { first++; return false; });
    let k = 1;
    for (; ; k++) {
      let polls = 0;
      const { visits, set } = run(w, { stop: () => ++polls === k });
      if (visits >= 0) break;
      expect(visits, `poll ${k}`).toBe(-1);
      expect(set.size, `poll ${k}`).toBe(0);
    }
    expect(k - 1).toBeGreaterThan(first);
  });

  test('a spring that turns to rock: the flow sink never names its voxel, and every voxel it names is wet at the end', () => {
    // The lava spring runs into (1, 2) and (2, 2) until the water spring above falls on it.
    const w = box().setFluid(0, 2, 0, LAVA_SOURCE).setBlock(1, 2, 0, AIR).setBlock(2, 2, 0, AIR)
      .setBlock(0, 3, 0, AIR).setFluid(0, 4, 0, WATER_SOURCE);
    const settled = (c: SettleContacts | null) => {
      const seeds = w.seeds();
      const set = new Map<number, number>();
      const flow = new Map<number, number>();
      settleWindow(c === null ? w : rocked(w, c), seeds, seeds.length, whole(w), { set: (x, y, z, b) => { set.set(w.key(x, y, z), b); } },
        createSettleScratch(), () => false, FLUID_MODE, seeds, seeds.length, { flow: (x, y, z, type) => { flow.set(w.key(x, y, z), type); } }, null, c);
      return { set, flow };
    };
    // Without contacts its flow is named.
    expect(settled(null).flow.get(w.key(1, 2, 0))).toBe(FLUID_LAVA);

    const c = createSettleContacts();
    const { set, flow } = settled(c);
    expect(sorted(c.rocks)).toEqual([[w.key(0, 2, 0), OBSIDIAN]]);
    expect(flow.has(w.key(0, 2, 0))).toBe(false);
    expect(sorted(flow)).toEqual([[w.key(0, 3, 0), FLUID_WATER]]);
    for (const [key, type] of flow) expect(fluidType(set.get(key) ?? NO_FLUID)).toBe(type);
  });

  test('the edge read outside: the rounds go on from what stands, with the preset\'s rock and no more than the contacts make', () => {
    // The corridor and its preset at z 0; water falling on a lava source at z 4, which both looks turn; and at z −4 a water
    // source 3 blocks from the window's edge, whose way only the drop beyond it, at x 8, decides: east, not west.
    const w = box().setFluid(4, 2, 0, WATER_SOURCE).setFluid(3, 2, 0, LAVA_SOURCE).setFluid(-1, 2, 0, WATER_SOURCE)
      .setFluid(0, 2, 4, LAVA_SOURCE).setBlock(0, 3, 4, AIR).setFluid(0, 4, 4, WATER_SOURCE);
    for (let x = 0; x <= 2; x++) w.setBlock(x, 2, 0, AIR);
    for (let x = 2; x <= 7; x++) w.setBlock(x, 2, -4, AIR);
    w.setFluid(5, 2, -4, WATER_SOURCE);
    const far: SettleFar = { solid: (x, y, z) => !(x === 8 && z === -4 && (y === 1 || y === 2)), fluid: () => NO_FLUID };
    const c = createSettleContacts();
    c.preset.push(w.key(3, 2, 0), OBSIDIAN);
    const s = createSettleScratch();
    const seeds = w.seeds();
    const set = new Map<number, number>();
    settleWindow(rocked(w, c), seeds, seeds.length, whole(w), { set: (x, y, z, b) => { set.set(w.key(x, y, z), b); } }, s,
      () => false, FLUID_MODE, null, 0, null, far, c);
    expect(typeof s.endedOn, 'the call ended on the far reads').toBe('object');
    expect([set.has(w.key(6, 2, -4)), set.has(w.key(4, 2, -4))]).toEqual([true, false]);
    expect(sorted(c.rocks)).toEqual([[w.key(3, 2, 0), OBSIDIAN], [w.key(0, 2, 4), OBSIDIAN]]);
    expect(c.rounds).toBe(2);
  });
});

describe('settleWindow with contacts: the rock that what lies outside the window makes, beyond the box (§4.8, step 4)', () => {
  /** A call with `far` over `w`: the rocks and the box's sink by world voxel, and how it ended. */
  function edge(w: ProtoWorld, box: readonly number[], far: SettleFar, o: { seeds?: Int32Array; popOrder?: number; stop?: () => boolean } = {}) {
    const c = createSettleContacts();
    const s = createSettleScratch(1 << 12); s.popOrder = o.popOrder ?? 0;
    const seeds = o.seeds ?? w.seeds();
    const set = new Map<string, number>();
    const visits = settleWindow(rocked(w, c), seeds, seeds.length, Int32Array.from(box),
      { set: (x, y, z, b) => { set.set(`${x},${y},${z}`, b); } }, s, o.stop ?? (() => false), FLUID_MODE, null, 0, null, far, c);
    const rocks = new Map<string, number>();
    for (const [key, state] of c.rocks) {
      const x = w.x0 + (key % w.W);
      const z = w.z0 + (Math.floor(key / w.W) % w.W);
      rocks.set(`${x},${Math.floor(key / (w.W * w.W)) - 64},${z}`, state);
    }
    return { rocks, set, visits, rounds: c.rounds, endedOn: s.endedOn };
  }

  /** Stage D's box, a column, in a window `margin` blocks wider on each side, of rock. */
  const D_BOX = [0, 0, 16, 16];
  const dWindow = (margin: number): ProtoWorld => new ProtoWorld(-margin, -margin, 16 + 2 * margin, 0, 40, () => STONE);
  /** Opens (x, y, z) where `w` holds it. */
  const open = (w: ProtoWorld, x: number, y: number, z = 4): void => { if (x >= w.x0 && x < w.x1) w.setBlock(x, y, z, AIR); };
  /** Rock but for the corridor's last voxel, x 48: the first one that a margin of 32 does not hold. */
  const corridorFar: SettleFar = { solid: (x, y, z) => !(x === 48 && y === 30 && z === 4), fluid: () => NO_FLUID };
  /** The water source 3 blocks from the edge of a margin of 32: only what lies at x 48 says whether it also runs west, to x 38. */
  const corridor = (w: ProtoWorld): ProtoWorld => {
    for (let x = 38; x <= 48; x++) open(w, x, 30);
    return w.setFluid(45, 30, 4, WATER_SOURCE);
  };

  /** The corridor's water ends beside a lava source whose lava runs down a staircase, a block every 2, through the box. */
  const staircase = (margin: number): ProtoWorld => {
    const w = corridor(dWindow(margin)).setFluid(37, 30, 4, LAVA_SOURCE);
    for (let x = 36; x >= 1; x--) for (let up = 0; up <= 1; up++) open(w, x, 30 - ((37 - x) >> 1) + up);
    return w;
  };

  test('stage D\'s own size: the water that turns a lava source 21 blocks from the box dries the box, as in a wider window', () => {
    const wide = edge(staircase(48), D_BOX, corridorFar);
    expect([...wide.rocks]).toEqual([['37,30,4', OBSIDIAN]]);
    expect([wide.set.size, wide.rounds]).toEqual([0, 2]);
    // Without the water its lava runs through the box.
    expect(edge(staircase(32).setBlock(45, 30, 4, STONE).setFluid(45, 30, 4, NO_FLUID), D_BOX, corridorFar).set.size).toBeGreaterThan(10);

    const own = edge(staircase(32), D_BOX, corridorFar);
    expect(typeof own.endedOn, 'the call ended on the far reads').toBe('object');
    expect([[...own.rocks], [...own.set], own.rounds]).toEqual([[...wide.rocks], [], 2]);
  });

  test('a contact with lava that the same round cuts: the look is made each round, not after the last', () => {
    // The lava (34) reaches x 37, beside the corridor's end, in the first round alone: water falls on its source.
    const cut = (margin: number): ProtoWorld => {
      const w = corridor(dWindow(margin)).setFluid(34, 30, 4, LAVA_SOURCE).setFluid(34, 32, 4, WATER_SOURCE);
      for (const x of [35, 36, 37]) open(w, x, 30);
      open(w, 34, 31);
      return w;
    };
    const wide = edge(cut(48), D_BOX, corridorFar);
    expect(new Map(wide.rocks)).toEqual(new Map([['34,30,4', OBSIDIAN], ['37,30,4', COBBLESTONE]]));
    const own = edge(cut(32), D_BOX, corridorFar);
    expect(own.rocks).toEqual(wide.rocks);
    expect(own.rounds).toBe(wide.rounds);
  });

  test('the look runs through the voxels its own round turns: their rock is laid after it', () => {
    // Lava (39) runs to x 42 and into a side way at z 3; a sure water run ends at (42, 4), which turns. The uncertain water
    // passes there in the first round and meets the lava of the side way at (41, 2).
    const through = (margin: number): ProtoWorld => {
      const w = dWindow(margin).setFluid(39, 30, 4, LAVA_SOURCE).setFluid(44, 30, 4, WATER_SOURCE).setFluid(42, 30, 11, WATER_SOURCE);
      for (const x of [40, 41, 42, 43, 45, 46, 47, 48]) open(w, x, 30);
      for (let z = 5; z <= 10; z++) open(w, 42, 30, z);
      open(w, 41, 30, 3);
      open(w, 41, 30, 2);
      return w;
    };
    const wide = edge(through(48), D_BOX, corridorFar);
    expect(wide.rocks.get('41,30,3')).toBe(COBBLESTONE);
    expect(edge(through(32), D_BOX, corridorFar).rocks).toEqual(wide.rocks);
  });

  test('an uncertain offer that touches no lava, outside the box: the first look stands', () => {
    const own = edge(corridor(dWindow(32)), D_BOX, corridorFar);
    expect([own.endedOn, own.rocks.size, own.rounds]).toEqual(['unknown', 0, 1]);
  });

  /**
   * `randomProtoWorld(seed)` in a window 1 block wider on each side, of rock but for one voxel in 12 of every third row beside the inner
   * window, every second of these with a pit 1 deep below it, what `ringFar` answers for the inner window alone. The inner
   * voxel beside a pit is rock, so no flow comes back in: the wide window alone gives the truth.
   */
  const ringed = (seed: number): { inner: ProtoWorld; wide: ProtoWorld; ringFar: SettleFar } => {
    const inner = randomProtoWorld(seed);
    const wide = new ProtoWorld(inner.x0 - 1, inner.z0 - 1, inner.W + 2, inner.yLo, inner.H, () => STONE);
    const rng = new Xoshiro128(seed + 1000);
    for (let y = inner.yLo + 2; y < inner.yLo + inner.H; y += 3) {
      for (let i = 0; i < inner.W; i++) {
        for (let side = 0; side < 4; side++) {
          if (rng.nextInt(12) !== 0) continue;
          const pit = rng.nextInt(2) === 0;
          const along = side < 2 ? inner.x0 + i : inner.z0 + i;
          const out = side === 0 ? inner.z0 - 1 : side === 1 ? inner.z1 : side === 2 ? inner.x0 - 1 : inner.x1;
          const beside = side === 0 || side === 2 ? out + 1 : out - 1;
          const at = (c: number): [number, number] => (side < 2 ? [along, c] : [c, along]);
          wide.setBlock(at(out)[0], y, at(out)[1], AIR);
          if (!pit) continue;
          wide.setBlock(at(out)[0], y - 1, at(out)[1], AIR);
          const [bx, bz] = at(beside);
          inner.setFluid(bx, y - 1, bz, NO_FLUID).setBlock(bx, y - 1, bz, STONE);
        }
      }
    }
    for (let y = inner.yLo; y < inner.yLo + inner.H; y++) {
      for (let z = inner.z0; z < inner.z1; z++) {
        for (let x = inner.x0; x < inner.x1; x++) wide.setFluid(x, y, z, inner.fluid(x, y, z)).setBlock(x, y, z, inner.block(x, y, z));
      }
    }
    return { inner, wide, ringFar: { solid: (x, y, z) => x < wide.x0 || x >= wide.x1 || z < wide.z0 || z >= wide.z1 || wide.block(x, y, z) !== AIR, fluid: () => NO_FLUID } };
  };

  test('60 random windows, 2 pop orders each: the box is a wider window\'s, and where the first look stands, so is every rock', () => {
    const allRock: SettleFar = { solid: () => true, fluid: () => NO_FLUID };
    let stood = 0;
    let again = 0;
    let rocks = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const { inner, wide, ringFar } = ringed(seed);
      const box = [inner.x0 + 10, inner.z0 + 10, inner.x1 - 10, inner.z1 - 10];
      const ref = edge(wide, box, allRock);
      const rocksIn = (m: ReadonlyMap<string, number>, [x0, z0, x1, z1]: ArrayLike<number> & Iterable<number>): string => [...m].filter(([at]) => {
        const [x, , z] = at.split(',').map(Number);
        return x! >= x0! && x! < x1! && z! >= z0! && z! < z1!;
      }).sort().join(' ');
      for (const popOrder of [0, seed]) {
        const own = edge(inner, box, ringFar, { popOrder });
        const at = `seed ${seed}, pop order ${popOrder}`;
        expect([...own.set].join(' '), at).toBe([...ref.set].join(' '));
        expect(rocksIn(own.rocks, box), at).toBe(rocksIn(ref.rocks, box));
        if (own.endedOn !== 'unknown') { again++; continue; }
        stood++;
        rocks += own.rocks.size;
        // On the far reads, a voxel at the window's own edge may touch fluid that stands outside, which no run follows.
        expect(rocksIn(own.rocks, whole(inner)), at).toBe(rocksIn(ref.rocks, whole(inner)));
      }
    }
    expect(Math.min(stood, again)).toBeGreaterThan(10);
    expect(rocks).toBeGreaterThan(100);
  });

  test('a stop at any pop, in the look at the edge of a round among them, returns −1 and the sink receives nothing', () => {
    // `stop` is polled once per 1,024 pops: sealed water sources, a pop each, move the second poll one pop at a time. In the
    // first window the look at the edge starts the call again; in the second it stands, and the box's own contact makes a
    // second round.
    const second = corridor(dWindow(32)).setFluid(4, 20, 4, LAVA_SOURCE).setFluid(4, 22, 4, WATER_SOURCE);
    open(second, 4, 21);
    for (const [w, ended] of [[staircase(32), 'object'], [second, 'string']] as const) {
      const own = w.seeds();
      const sheet: number[] = [];
      for (let z = 20; z < 47; z++) for (let x = -31; x < 9; x++) { w.setFluid(x, 5, z, WATER_SOURCE); sheet.push(w.key(x, 5, z)); }
      const alone = edge(w, D_BOX, corridorFar, { seeds: own });
      expect([typeof alone.endedOn, alone.rounds]).toEqual([ended, 2]);
      expect(alone.visits).toBeLessThan(1000);
      for (let pop = 0; pop < alone.visits; pop++) {
        const seeds = Int32Array.from([...sheet.slice(0, 1024 - pop), ...own]);
        let k = 1;
        for (; ; k++) {
          let polls = 0;
          const { visits, set } = edge(w, D_BOX, corridorFar, { seeds, stop: () => ++polls === k });
          if (visits >= 0) break;
          if (visits !== -1 || set.size !== 0) throw new Error(`pop ${pop}, poll ${k}: ${visits}, ${set.size} calls`);
        }
        expect(k - 1, `pop ${pop}`).toBeGreaterThanOrEqual(2);
      }
    }
  });
});
