import { describe, expect, test } from 'vitest';
import { MIN_Y } from '../../src/core/constants';
import { Xoshiro128 } from '../../src/core/rng';
import { createSettleScratch, settleWindow } from '../../src/gen/fluids/settle';
import { createPermanentFlow, feedsOut, type PermanentWorld } from '../../src/sim/permanentFlow';
import { createSimReader } from '../../src/sim/simReader';
import {
  FLUID_LAVA, FLUID_WATER, fluidFinite, fluidType, LAVA_SOURCE, NO_FLUID, packFluid, WATER_SOURCE,
} from '../../src/world/blocks/fluid';
import { FLUID_VALUE_DRY, FLUID_VALUE_SOURCE } from '../../src/world/blocks/fluidRules';
import { AIR, STONE } from '../../src/world/blocks/index';
import { randomProtoWorld, staircaseWorld, type ProtoWorld } from '../harness/protoWorld';
import { createSimWorld, type SimWorld } from '../harness/simWorld';

const water = (level: number, falling = false, unsettled = false): number => packFluid(FLUID_WATER, level, falling, unsettled);
const fluidAt = (w: SimWorld, x: number, y: number, z: number): number => w.value(x, y, z) & 0xFF;
const holdsWater = (w: SimWorld) => (x: number, y: number, z: number): boolean => w.value(x, y, z) >= 0 && fluidType(fluidAt(w, x, y, z)) === FLUID_WATER;
const holdsLava = (w: SimWorld) => (x: number, y: number, z: number): boolean => w.value(x, y, z) >= 0 && fluidType(fluidAt(w, x, y, z)) === FLUID_LAVA;
const never = (): boolean => false;

/** A stone plane (y ≤ 0) under air, 32 × 24 × 32 centred on the origin (`planeWorld`'s window). */
const plane = (): SimWorld => createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, (y) => (y <= 0 ? STONE : AIR));
/** Solid stone, the same window: the test carves its passages. */
const rock = (): SimWorld => createSimWorld({ x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 }, () => STONE);

/** A `SimWorld` over a `ProtoWorld` window (its blocks, proto fluid and cave bytes copied), not yet generated. */
function simOf(p: ProtoWorld, fill: (y: number) => number): SimWorld {
  const w = createSimWorld({ x0: p.x0, y0: p.yLo, z0: p.z0, w: p.W, h: p.H, d: p.W }, fill);
  w.proto.blocks.set(p.blocks);
  w.proto.fluids.set(p.fluids);
  w.proto.caves.set(p.caves);
  return w;
}

/** The `PermanentWorld` over `w`'s reader with the named predicates (lava defaults to the current lava). */
function permWorld(w: SimWorld, passes: PermanentWorld['passes'], permanent: PermanentWorld['permanent'], lava: PermanentWorld['lava'] = holdsLava(w)): PermanentWorld {
  return { reader: createSimReader(w), passes, permanent, lava };
}

const windowOf = (w: SimWorld): Int32Array => Int32Array.from([w.box.x0, w.box.z0, w.box.x0 + w.box.w, w.box.z0 + w.box.d]);
const triples = (...xyz: Array<[number, number, number]>): Int32Array => Int32Array.from(xyz.flat());

/** Runs one derivation over `w`'s whole window (window = box). */
function derive(w: SimWorld, pw: PermanentWorld, seeds: Int32Array) {
  const f = createPermanentFlow();
  const pops = f.derive(pw, windowOf(w), windowOf(w), seeds, seeds.length / 3);
  return { f, pops };
}

describe('the permanent derivation: the settle\'s pairs from standing permanent sources (SP7c §3.3, D19)', () => {
  test('on 8 random water-only windows with a random third of the proto sources declared finite, derivedByte equals the settle run with those seeds withheld', () => {
    const f = createPermanentFlow();
    let compared = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const p = randomProtoWorld(seed, { lava: false });
      const all = p.seeds();
      const rng = new Xoshiro128(700 + seed);
      const finite = new Set<number>();
      for (const k of all) if (rng.nextInt(3) === 0) finite.add(k);
      expect(finite.size).toBeGreaterThan(0);
      const kept = all.filter((k) => !finite.has(k));
      // G′: the settle with the finite seeds withheld (their voxels keep their proto sources).
      const g = new Map<number, number>();
      settleWindow(p, kept, kept.length, Int32Array.from([p.x0, p.z0, p.x1, p.z1]), { set: (x, y, z, byte) => { g.set(p.key(x, y, z), byte); } }, createSettleScratch(), () => false);
      const gByte = (x: number, y: number, z: number): number => g.get(p.key(x, y, z)) ?? p.fluid(x, y, z);
      const w = simOf(p, () => AIR);
      w.generate(kept);
      const outsideF = (x: number, y: number, z: number): boolean => !finite.has(p.key(x, y, z));
      const gWater = (x: number, y: number, z: number): boolean =>
        x >= p.x0 && x < p.x1 && z >= p.z0 && z < p.z1 && fluidType(gByte(x, y, z)) === FLUID_WATER && outsideF(x, y, z);
      const pw = permWorld(w, gWater, gWater, never);
      const seeds: number[] = [];
      for (const k of kept) seeds.push(p.x0 + (k % p.W), MIN_Y + Math.floor(k / (p.W * p.W)), p.z0 + (Math.floor(k / p.W) % p.W));
      const box = Int32Array.from([p.x0, p.z0, p.x1, p.z1]);
      expect(f.derive(pw, box, box, Int32Array.from(seeds), kept.length)).toBeGreaterThan(0);
      for (let y = p.yLo; y < p.yLo + p.H; y++) {
        for (let z = p.z0; z < p.z1; z++) {
          for (let x = p.x0; x < p.x1; x++) {
            if (!outsideF(x, y, z)) continue;
            const b = gByte(x, y, z);
            if (fluidType(b) === FLUID_WATER) {
              expect(f.derivedByte(x, y, z), `${x},${y},${z}`).toBe(b);
              compared++;
            } else expect(f.derivedByte(x, y, z), `${x},${y},${z}`).toBe(-1);
          }
        }
      }
    }
    expect(compared).toBeGreaterThan(500);
  });

  test('a lone source on a plane: the radius-7 diamond', () => {
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
    w.generate();
    const { f } = derive(w, permWorld(w, holdsWater(w), holdsWater(w)), triples([0, 1, 0]));
    let n = 0;
    for (let z = -16; z < 16; z++) {
      for (let x = -16; x < 16; x++) {
        const m = Math.abs(x) + Math.abs(z);
        if (m <= 7) {
          expect(f.derivedByte(x, 1, z)).toBe(m === 0 ? WATER_SOURCE : water(m));
          expect(f.derivedByte(x, 1, z)).toBe(fluidAt(w, x, 1, z));
          n++;
        } else expect(f.derivedByte(x, 1, z)).toBe(-1);
        expect(f.derivedByte(x, 2, z)).toBe(-1);
        expect(f.pullCode(x, 1, z)).toBe(FLUID_VALUE_DRY);
      }
    }
    expect(n).toBe(113);

    // With the flows cleared only the source holds water: its 4 sides take the pull level 1, nothing else.
    w.clearFlows();
    const c = derive(w, permWorld(w, holdsWater(w), holdsWater(w)), triples([0, 1, 0])).f;
    const sides = new Set(['1,0', '-1,0', '0,1', '0,-1']);
    for (let y = -4; y < 20; y++) {
      for (let z = -16; z < 16; z++) {
        for (let x = -16; x < 16; x++) {
          const side = y === 1 && sides.has(`${x},${z}`);
          expect(c.pullByte(x, y, z), `${x},${y},${z}`).toBe(side ? packFluid(1, 1) : -1);
          expect(c.pullCode(x, y, z)).toBe(side ? 2 : FLUID_VALUE_DRY);
          expect(c.derivedByte(x, y, z)).toBe(x === 0 && y === 1 && z === 0 ? WATER_SOURCE : -1);
        }
      }
    }
  });

  test('forEachInBox lists exactly the box\'s voxels holding a pair or a pull, with their answers (SP7c §3.3)', () => {
    // The staircase's capped spring front (pairs, bit 6) beside written finite water (pulls), the box a part of the window.
    const w = simOf(staircaseWorld(WATER_SOURCE), () => STONE);
    w.generate();
    const finite = (AIR << 8) | packFluid(FLUID_WATER, 4, false, false, true);
    for (let x = 6; x <= 7; x++) for (let y = 8; y <= 12; y++) if (holdsWater(w)(x, y, 0)) w.write(x, y, 0, finite);
    const perm = (x: number, y: number, z: number): boolean => holdsWater(w)(x, y, z) && !fluidFinite(fluidAt(w, x, y, z));
    const f = createPermanentFlow();
    const box = Int32Array.from([2, -3, 13, 4]);
    f.derive(permWorld(w, perm, perm), windowOf(w), box, triples([0, 12, 0]), 1);
    const seen = new Map<string, [number, number, number]>();
    f.forEachInBox((x, y, z, derived, pullCode, pullByte) => {
      expect(seen.has(`${x},${y},${z}`), 'each voxel once').toBe(false);
      seen.set(`${x},${y},${z}`, [derived, pullCode, pullByte]);
    });
    let pairs = 0;
    let pulls = 0;
    for (let y = w.box.y0; y < w.box.y0 + w.box.h; y++) {
      for (let z = w.box.z0; z < w.box.z0 + w.box.d; z++) {
        for (let x = w.box.x0; x < w.box.x0 + w.box.w; x++) {
          const want: [number, number, number] = [f.derivedByte(x, y, z), f.pullCode(x, y, z), f.pullByte(x, y, z)];
          const listed = want[0] >= 0 || want[1] < FLUID_VALUE_DRY;
          expect(seen.get(`${x},${y},${z}`), `${x},${y},${z}`).toEqual(listed ? want : undefined);
          if (want[0] >= 0) pairs++;
          if (want[1] < FLUID_VALUE_DRY) pulls++;
        }
      }
    }
    expect(pairs, 'pairs in the box').toBeGreaterThan(3);
    expect(pulls, 'pulls in the box').toBeGreaterThan(0);
    expect([...seen.keys()].every((k) => { const [x, , z] = k.split(',').map(Number); return x! >= 2 && x! < 13 && z! >= -3 && z! < 4; })).toBe(true);
  });

  test('a voxel at the cap carries bit 6 exactly as the settle', () => {
    const w = simOf(staircaseWorld(WATER_SOURCE), () => STONE);
    w.generate();
    const { f } = derive(w, permWorld(w, holdsWater(w), holdsWater(w)), triples([0, 12, 0]));
    expect(fluidAt(w, 12, 6, 0)).toBe(water(0, true, true));
    expect(f.derivedByte(12, 6, 0)).toBe(water(0, true, true));
    expect(f.derivedByte(12, 7, 0)).toBe(water(2));
    for (let y = -4; y <= 13; y++) expect(f.derivedByte(13, y, 0)).toBe(-1);
    let wet = 0;
    for (let x = -4; x < 28; x++) {
      for (let y = -4; y < 20; y++) {
        const b = fluidAt(w, x, y, 0);
        expect(f.derivedByte(x, y, 0), `${x},${y}`).toBe(fluidType(b) === FLUID_WATER ? b : -1);
        if (fluidType(b) === FLUID_WATER) wet++;
      }
    }
    // The 13 voxels of the run (x 0 … 12) and the 6 falls at its steps (x 2, 4, …, 12).
    expect(wet).toBe(19);
  });

  test('an offer into a written finite voxel becomes its pull, the least by code, and is not pushed', () => {
    // A corridor at z = 0, y = 1, x −3 … 8 in rock: proto sources at x 0 and x 5. Finite 4/8 written at x −1 (x −2,
    // x −3 dried) and at x 1, which x 2's flow from x 5 also offers (level 4, code 5).
    const w = rock();
    for (let x = -3; x <= 8; x++) w.setBlock(x, 1, 0, AIR);
    w.setFluid(0, 1, 0, WATER_SOURCE).setFluid(5, 1, 0, WATER_SOURCE);
    w.generate();
    expect(fluidAt(w, 2, 1, 0)).toBe(water(2));
    const finite = (AIR << 8) | packFluid(FLUID_WATER, 4, false, false, true);
    w.write(-1, 1, 0, finite);
    w.write(1, 1, 0, finite);
    w.write(-2, 1, 0, AIR << 8);
    w.write(-3, 1, 0, AIR << 8);
    const perm = (x: number, y: number, z: number): boolean => holdsWater(w)(x, y, z) && !fluidFinite(fluidAt(w, x, y, z));
    const { f } = derive(w, permWorld(w, perm, perm), triples([5, 1, 0], [0, 1, 0]));
    for (const x of [-1, 1]) {
      expect(f.pullCode(x, 1, 0)).toBe(2);
      expect(f.pullByte(x, 1, 0)).toBe(water(1));
      expect(f.derivedByte(x, 1, 0)).toBe(-1);
    }
    // Not pushed: nothing beyond x −1 is offered, and x 2 keeps only its derivation from x 5.
    expect(f.pullCode(-2, 1, 0)).toBe(FLUID_VALUE_DRY);
    expect(f.pullCode(-3, 1, 0)).toBe(FLUID_VALUE_DRY);
    expect(f.derivedByte(2, 1, 0)).toBe(water(3));
  });

  test('an offer into untouched generated finite water is accepted, pushed and kept as its pull (Spec correction 9)', () => {
    // A corridor x 0 … 3 at z = 0, y = 1: a lake source at x 0 (finite, withheld), a permanent source at x 3. x 1
    // holds the lake's untouched flow, x 2 the permanent flow.
    const w = rock();
    for (let x = 0; x <= 3; x++) w.setBlock(x, 1, 0, AIR);
    w.setFluid(0, 1, 0, WATER_SOURCE).setFluid(3, 1, 0, WATER_SOURCE);
    w.generate();
    expect(fluidAt(w, 1, 1, 0)).toBe(water(1));
    const perm = (x: number, y: number, z: number): boolean => y === 1 && z === 0 && (x === 2 || x === 3);
    const { f } = derive(w, permWorld(w, holdsWater(w), perm), triples([3, 1, 0]));
    expect(f.derivedByte(2, 1, 0)).toBe(water(1));
    expect(f.pullCode(2, 1, 0)).toBe(FLUID_VALUE_DRY);
    // Accepted (its pair), kept as its pull, and pushed (it offers the lake's source on).
    expect(f.derivedByte(1, 1, 0)).toBe(water(2));
    expect(f.pullCode(1, 1, 0)).toBe(3);
    expect(f.pullByte(1, 1, 0)).toBe(water(2));
    expect(f.pullCode(0, 1, 0)).toBe(4);
    // The lake's source is touched as (source, 0) and never beaten.
    expect(f.derivedByte(0, 1, 0)).toBe(WATER_SOURCE);
  });

  test('an offer into lava is dropped', () => {
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
    w.write(1, 1, 0, (AIR << 8) | packFluid(FLUID_LAVA, 2));
    const wet = (x: number, y: number, z: number): boolean => holdsWater(w)(x, y, z) || holdsLava(w)(x, y, z);
    const { f } = derive(w, permWorld(w, wet, never), triples([0, 1, 0]));
    expect(f.pullCode(1, 1, 0)).toBe(FLUID_VALUE_DRY);
    expect(f.derivedByte(1, 1, 0)).toBe(-1);
    expect(f.pullCode(-1, 1, 0)).toBe(2);
    expect(f.pullCode(0, 1, 1)).toBe(2);
  });

  test('two flows feeding each other with no seed get no pair', () => {
    const w = plane();
    w.write(0, 1, 0, (AIR << 8) | water(1));
    w.write(1, 1, 0, (AIR << 8) | water(1));
    const pw = permWorld(w, holdsWater(w), holdsWater(w));
    // Their voxels are no proto sources, so as seeds they are refused; with no seed nothing pops.
    for (const seeds of [triples([0, 1, 0], [1, 1, 0]), new Int32Array(0)]) {
      const { f, pops } = derive(w, pw, seeds);
      expect(pops).toBe(0);
      for (const x of [-1, 0, 1, 2]) {
        expect(f.derivedByte(x, 1, 0)).toBe(-1);
        expect(f.pullCode(x, 1, 0)).toBe(FLUID_VALUE_DRY);
      }
    }
  });

  test('the new-source rule over standing sources', () => {
    // Between two standing generated sources over rock: a pull at value source.
    const a = plane().setFluid(0, 1, 0, WATER_SOURCE).setFluid(2, 1, 0, WATER_SOURCE);
    a.generate();
    a.clearFlows();
    const ra = derive(a, permWorld(a, holdsWater(a), holdsWater(a)), triples([0, 1, 0], [2, 1, 0])).f;
    expect(ra.pullCode(1, 1, 0)).toBe(FLUID_VALUE_SOURCE);
    expect(ra.pullByte(1, 1, 0)).toBe(WATER_SOURCE);

    // Between one and a source the sim wrote (no proto): above source, and the written source is no seed.
    const b = plane().setFluid(0, 1, 0, WATER_SOURCE);
    b.generate();
    b.clearFlows();
    b.write(2, 1, 0, (AIR << 8) | WATER_SOURCE);
    const rb = derive(b, permWorld(b, holdsWater(b), holdsWater(b)), triples([0, 1, 0], [2, 1, 0])).f;
    expect(rb.pullCode(1, 1, 0)).toBeGreaterThan(FLUID_VALUE_SOURCE);
    expect(rb.pullCode(1, 1, 0)).toBe(2);
    expect(rb.derivedByte(2, 1, 0)).toBe(-1);
  });

  test('a lake\'s sources never offer, but count for the new-source rule', () => {
    // A permanent source at x 0 and a lake source at x 2 (withheld), the flows cleared.
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE).setFluid(2, 1, 0, WATER_SOURCE);
    w.generate();
    w.clearFlows();
    const perm = (x: number, y: number, z: number): boolean => x === 0 && y === 1 && z === 0;
    const { f } = derive(w, permWorld(w, holdsWater(w), perm), triples([0, 1, 0]));
    expect(f.pullCode(1, 1, 0)).toBe(FLUID_VALUE_SOURCE);
    for (const [x, z] of [[3, 0], [2, 1], [2, -1]] as const) expect(f.pullCode(x, 1, z)).toBe(FLUID_VALUE_DRY);
    expect(f.pullCode(-1, 1, 0)).toBe(2);
  });
});

describe('feedsOut: the settle\'s seed target over the reader (SP7c §3.3)', () => {
  test('a dry side: true', () => {
    const w = plane().setFluid(0, 1, 0, WATER_SOURCE);
    expect(feedsOut(createSimReader(w), 0, 1, 0)).toBe(true);
  });

  test('surrounded by sources and rock: false', () => {
    const w = rock();
    for (const [x, z] of [[0, 0], [1, 0], [-1, 0], [0, 1]] as const) w.setFluid(x, 1, z, WATER_SOURCE);
    expect(feedsOut(createSimReader(w), 0, 1, 0)).toBe(false);
  });

  test('dry below: true', () => {
    const w = rock().setFluid(0, 1, 0, WATER_SOURCE).setBlock(0, 0, 0, AIR);
    expect(feedsOut(createSimReader(w), 0, 1, 0)).toBe(true);
  });

  test('a lava proto source beside is not a target', () => {
    const w = rock().setFluid(0, 1, 0, WATER_SOURCE).setFluid(1, 1, 0, LAVA_SOURCE);
    expect(feedsOut(createSimReader(w), 0, 1, 0)).toBe(false);
    w.write(1, 1, 0, AIR << 8);
    expect(feedsOut(createSimReader(w), 0, 1, 0)).toBe(true);
  });
});

describe('randomProtoWorld({ lava: false }) (the SP7c plan, Task 11)', () => {
  test('the default window with its lava voxels cleared, every other voxel unchanged', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const d = randomProtoWorld(seed);
      const q = randomProtoWorld(seed, { lava: false });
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
