import { describe, expect, test } from 'vitest';
import { createSettleWindowReader } from '../../src/gen/fluids/settle';
import { createSimReader, standingProto, type SimAccess } from '../../src/sim/simReader';
import { FLUID_VALUE_SOURCE, OFFER_STRIDE, ruleOffers, type FluidRuleReader } from '../../src/world/blocks/fluidRules';
import { FLUID_WATER, fluidType, LAVA_SOURCE, NO_FLUID, packFluid, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, FLUID_MODE, OBSIDIAN, STONE } from '../../src/world/blocks/index';
import { createSimWorld, type SimWorld } from '../harness/simWorld';

/**
 * The fixture (32 × 24 × 32 at x0 = z0 = −16, y −4 … 19; stone at y ≤ 0), `generate()`d:
 * - a mesa x −6 … 2, z −4 … 4, stone y 1 … 4, with a 3 × 3 basin at y 4 (x −1 … 1, z −1 … 1) holding proto
 *   `WATER_SOURCE`, and a gap in its east rim at (2, 4, 0);
 * - a one-block step east of it: ground x 3 … 10, z −4 … 4 at y 1 … 2, so the pool spills through the gap (level 1 at
 *   (2, 4, 0)), falls at x 3 and spreads on the step: the settle-formed flows;
 * - a standing `LAVA_SOURCE` at (−10, 1, −10) in a pocket walled on four sides, open above.
 */
function fixture(): SimWorld {
  const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
  for (let x = -6; x <= 2; x++) for (let z = -4; z <= 4; z++) for (let y = 1; y <= 4; y++) w.setBlock(x, y, z, STONE);
  for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) w.setFluid(x, 4, z, WATER_SOURCE);
  w.setBlock(2, 4, 0, AIR);
  for (let x = 3; x <= 10; x++) for (let z = -4; z <= 4; z++) for (let y = 1; y <= 2; y++) w.setBlock(x, y, z, STONE);
  w.setFluid(-10, 1, -10, LAVA_SOURCE);
  for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) w.setBlock(-10 + dx, 1, -10 + dz, STONE);
  w.generate();
  return w;
}

const water = (level: number, falling = false): number => packFluid(FLUID_WATER, level, falling);
/** A drained pool voxel: 3/8 of finite water (level 5, bit 7). */
const DRAINED = (AIR << 8) | packFluid(FLUID_WATER, 5, false, false, true);
/** User water: 8/8 finite (`WATER_SOURCE | FLUID_FINITE`). */
const USER_WATER = (AIR << 8) | 144;

describe('the runtime reader: protoFluid is the generated proto as it still stands (SP7c §3.1, D18)', () => {
  test('an untouched proto lake source answers its proto byte', () => {
    const w = fixture();
    const r = createSimReader(w);
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) expect(r.protoFluid(x, 4, z)).toBe(WATER_SOURCE);
  });

  test('a drained proto source answers NO_FLUID', () => {
    const w = fixture();
    const r = createSimReader(w);
    w.write(0, 4, 0, DRAINED);
    expect(r.protoFluid(0, 4, 0)).toBe(NO_FLUID);
    expect(r.protoFluid(1, 4, 0)).toBe(WATER_SOURCE);
  });

  test('a settle-formed flow answers NO_FLUID', () => {
    const w = fixture();
    const r = createSimReader(w);
    expect(w.generated(2, 4, 0)).toBe((AIR << 8) | water(1));
    expect(w.generated(3, 3, 0)).toBe((AIR << 8) | water(0, true));
    expect(r.protoFluid(2, 4, 0)).toBe(NO_FLUID);
    expect(r.protoFluid(3, 3, 0)).toBe(NO_FLUID);
    expect(r.passable(2, 4, 0)).toBe(true);
  });

  test('user water in a voxel with no proto fluid answers NO_FLUID', () => {
    const w = fixture();
    const r = createSimReader(w);
    w.write(-12, 1, 8, USER_WATER);
    expect(r.protoFluid(-12, 1, 8)).toBe(NO_FLUID);
    expect(r.passable(-12, 1, 8)).toBe(true);
  });

  test('a lake voxel refilled to 8/8 with bit 7 answers its proto byte, as after a reload (Spec correction 7)', () => {
    const w = fixture();
    const r = createSimReader(w);
    w.write(0, 4, 0, DRAINED);
    expect(r.protoFluid(0, 4, 0)).toBe(NO_FLUID);
    w.write(0, 4, 0, USER_WATER);
    expect(r.protoFluid(0, 4, 0)).toBe(WATER_SOURCE);
    // After a reload the entry is gone and the voxel holds the generated 16: the same answer.
    w.write(0, 4, 0, (AIR << 8) | WATER_SOURCE);
    expect(r.protoFluid(0, 4, 0)).toBe(WATER_SOURCE);
  });

  test("standing proto lava answers its byte, which water's rules read as block", () => {
    const w = fixture();
    const r = createSimReader(w);
    expect(r.protoFluid(-10, 1, -10)).toBe(LAVA_SOURCE);
    const out = new Int32Array(9 * OFFER_STRIDE);
    const offersInto = (x: number, y: number, z: number, tx: number, ty: number, tz: number): number => {
      const n = ruleOffers(FLUID_WATER, r, x, y, z, FLUID_VALUE_SOURCE, out);
      let hits = 0;
      for (let o = 0; o < n * OFFER_STRIDE; o += OFFER_STRIDE) if (x + out[o]! === tx && y + out[o + 1]! === ty && z + out[o + 2]! === tz) hits++;
      return hits;
    };
    // A water source above the lava offers nothing into it; above dry air the same source falls.
    expect(offersInto(-10, 2, -10, -10, 1, -10)).toBe(0);
    expect(offersInto(-12, 2, 8, -12, 1, 8)).toBe(1);
  });

  test('passable reads the current block', () => {
    const w = fixture();
    const r = createSimReader(w);
    expect(r.passable(-12, 1, 8)).toBe(true);
    w.write(-12, 1, 8, STONE << 8);
    expect(r.passable(-12, 1, 8)).toBe(false);
    expect(r.passable(0, 3, 0)).toBe(false);
    w.write(0, 3, 0, AIR << 8);
    expect(r.passable(0, 3, 0)).toBe(true);
  });

  test('the reader answers current values', () => {
    const w = fixture();
    w.write(0, 4, 0, STONE << 8);
    const now = createSimReader(w);
    expect(now.passable(0, 4, 0)).toBe(false);
    expect(now.protoFluid(0, 4, 0)).toBe(NO_FLUID);
  });

  test('an unpublished column reads block', () => {
    const w = fixture();
    const r = createSimReader(w);
    w.unpublish(0, 0);
    expect(w.value(0, 4, 0)).toBe(-1);
    expect(r.passable(0, 4, 0)).toBe(false);
    expect(r.protoFluid(0, 4, 0)).toBe(NO_FLUID);
    // The pool's other columns still read.
    expect(r.passable(-1, 4, -1)).toBe(true);
    expect(r.protoFluid(-1, 4, -1)).toBe(WATER_SOURCE);
    w.publish(0, 0);
    expect(r.passable(0, 4, 0)).toBe(true);
    expect(r.protoFluid(0, 4, 0)).toBe(WATER_SOURCE);
  });

  test("the reader on an untouched world gives the settle's offers", () => {
    const w = fixture();
    const sim = createSimReader(w);
    const settle = createSettleWindowReader();
    settle.bind(w.proto, FLUID_MODE);
    const a = new Int32Array(9 * OFFER_STRIDE);
    const b = new Int32Array(9 * OFFER_STRIDE);
    const offers = (r: FluidRuleReader, out: Int32Array, x: number, y: number, z: number, value: number): number =>
      ruleOffers(FLUID_WATER, r, x, y, z, value, out);
    let voxels = 0;
    let tuples = 0;
    const { x0, y0, z0, w: width, h } = w.box;
    for (let y = y0; y < y0 + h; y++) {
      for (let z = z0; z < z0 + width; z++) {
        for (let x = x0; x < x0 + width; x++) {
          if (fluidType(w.generated(x, y, z) & 0xFF) !== FLUID_WATER) continue;
          voxels++;
          for (const value of [FLUID_VALUE_SOURCE, 1 + 3]) {
            const na = offers(sim, a, x, y, z, value);
            const nb = offers(settle, b, x, y, z, value);
            expect(na, `${x},${y},${z} (${value})`).toBe(nb);
            const count = na * OFFER_STRIDE;
            expect(Array.from(a.subarray(0, count)), `${x},${y},${z} (${value})`).toEqual(Array.from(b.subarray(0, count)));
            tuples += na;
          }
        }
      }
    }
    expect(voxels).toBeGreaterThan(30);
    expect(tuples).toBeGreaterThan(voxels);
  });

  test('standingProto: the generated byte → its byte; another byte → 0; no proto fluid → 0; −1 → 0', () => {
    const w = fixture();
    expect(standingProto(w, (AIR << 8) | WATER_SOURCE, 0, 4, 0)).toBe(WATER_SOURCE);
    expect(standingProto(w, USER_WATER, 0, 4, 0)).toBe(WATER_SOURCE);
    expect(standingProto(w, (AIR << 8) | water(2), 0, 4, 0)).toBe(NO_FLUID);
    expect(standingProto(w, DRAINED, 0, 4, 0)).toBe(NO_FLUID);
    expect(standingProto(w, w.generated(2, 4, 0), 2, 4, 0)).toBe(NO_FLUID);
    expect(standingProto(w, (AIR << 8) | LAVA_SOURCE, -10, 1, -10)).toBe(LAVA_SOURCE);
    expect(standingProto(w, -1, 0, 4, 0)).toBe(NO_FLUID);
    expect(standingProto(w, (AIR << 8) | WATER_SOURCE, 40, 4, 0)).toBe(NO_FLUID);
  });

  test('contact rock: the source under it stands no longer, dug or not (SP8b1 §4.5)', () => {
    const w = fixture();
    /** The fixture, with the pool's middle source turned to obsidian as D's rounds leave it. */
    const a: SimAccess = {
      published: () => true,
      value: (x, y, z) => a.generated(x, y, z),
      protoFluid: (x, y, z) => w.protoFluid(x, y, z),
      generated: (x, y, z) => (x === 0 && y === 4 && z === 0 ? OBSIDIAN << 8 : w.generated(x, y, z)),
    };
    expect(a.protoFluid(0, 4, 0)).toBe(WATER_SOURCE);
    expect(standingProto(a, AIR << 8, 0, 4, 0)).toBe(NO_FLUID);
    expect(standingProto(a, OBSIDIAN << 8, 0, 4, 0)).toBe(NO_FLUID);
    // The source beside it stands.
    expect(standingProto(a, (AIR << 8) | WATER_SOURCE, 1, 4, 0)).toBe(WATER_SOURCE);
  });
});
