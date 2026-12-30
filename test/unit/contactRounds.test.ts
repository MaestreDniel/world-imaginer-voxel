/**
 * The settle's contact rounds (SP8b1 spec §4.8; the SP8b1 plan, Task 10a): `settleWindow` with `contacts` turns every
 * voxel where water meets lava to rock and settles again with that rock solid, until nothing touches. By hand cases, and
 * against `byHand`, the same rounds written plainly over whole windows with the settle alone.
 */
import { describe, expect, test } from 'vitest';
import {
  createSettleContacts, createSettleScratch, settleWindow, type SettleContacts, type SettleFar, type SettleSource,
} from '../../src/gen/fluids/settle';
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

function run(w: ProtoWorld, o: { preset?: number[]; seeds?: Int32Array; popOrder?: number; stop?: () => boolean } = {}) {
  const c = createSettleContacts(); c.preset.push(...(o.preset ?? []));
  const s = createSettleScratch(); s.popOrder = o.popOrder ?? 0;
  const set = new Map<number, number>(); const seeds = o.seeds ?? w.seeds();
  const visits = settleWindow(rocked(w, c), seeds, seeds.length, whole(w),
    { set: (x, y, z, b) => { set.set(w.key(x, y, z), b); } }, s, o.stop ?? (() => false), FLUID_MODE, null, 0, null, null, c);
  return { c, set, visits };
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
  for (let y = w.yLo; y < w.yLo + w.H; y++) {
    for (let z = w.z0; z < w.z1; z++) {
      for (let x = w.x0; x < w.x1; x++) {
        const key = w.key(x, y, z);
        if (bytes[key - base] === NO_FLUID) continue;
        if (turns(x, y, z)) out.set(key, bytes[key - base] === LAVA_SOURCE ? OBSIDIAN : COBBLESTONE);
        else if (isWater(x, y, z) && isLava(x, y + 1, z) && !turns(x, y + 1, z)) out.set(key, STONE);
      }
    }
  }
  return out;
}

/** The pairs that touch in the protos, as a preset: key, state, key, state, … (`fluids` is in key order from the band's base). */
const presetOf = (w: ProtoWorld): number[] => [...touching(w, w.fluids)].flat();

/** The rounds by hand: the settle alone, then the rule over the whole window, until no voxel turns. */
function byHand(w: ProtoWorld, preset: readonly number[]): { rocks: Map<number, number>; bytes: Map<number, number>; rounds: number } {
  const rocks = new Map<number, number>();
  for (let i = 0; i < preset.length; i += 2) rocks.set(preset[i]!, preset[i + 1]!);
  const seeds = w.seeds();
  const s = createSettleScratch();
  const base = baseOf(w);
  for (let rounds = 1; ; rounds++) {
    const bytes = new Map<number, number>();
    settleWindow(rocked(w, { rocks }), seeds, seeds.length, whole(w), { set: (x, y, z, b) => { bytes.set(w.key(x, y, z), b); } },
      s, () => false, FLUID_MODE, null, 0, null, null, null);
    const merged = w.fluids.slice();
    for (const [key, byte] of bytes) merged[key - base] = byte;
    for (const key of rocks.keys()) merged[key - base] = NO_FLUID;
    const found = touching(w, merged);
    if (found.size === 0) return { rocks, bytes, rounds };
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
  test('60 random windows, 3 pop orders each, the pairs of the protos as preset in every second one: the same rocks, rounds and sink, and no contact left', () => {
    let rocks = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const w = randomProtoWorld(seed);
      const preset = seed % 2 === 0 ? presetOf(w) : [];
      const hand = byHand(w, preset);
      rocks += hand.rocks.size;
      const handRocks = sorted(hand.rocks).join(' ');
      const handBytes = sorted(hand.bytes).join(' ');
      for (const popOrder of [0, seed * 1000 + 1, seed * 1000 + 2]) {
        const { c, set } = run(w, { preset, popOrder });
        const at = `seed ${seed}, pop order ${popOrder}`;
        expect(sorted(c.rocks).join(' '), at).toBe(handRocks);
        expect(c.rounds, at).toBe(hand.rounds);
        expect(sorted(set).join(' '), at).toBe(handBytes);
        for (const byte of set.values()) if (fluidUnsettled(byte)) throw new Error(`${at}: a byte with bit 6`);
      }
    }
    expect(rocks).toBeGreaterThan(100);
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

  test('the edge read outside: the rounds start again from the preset, with no rock of the first look laid', () => {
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
