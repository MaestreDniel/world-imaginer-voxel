/**
 * What an edit batch wakes (SP7e spec §6.2, `wake.ts`): nothing where no fluid is near; else the 7 voxels of each edited
 * voxel with fluid within 2 steps, and `wakeSet`, for water and for lava, where fluid lies in that set's reach and the
 * voxel's passing or standing source changed. On `simWorld`'s arrays, against an oracle written from the rule with no
 * sections. The store's answer (`fluidFree`) is `simWriter.test.ts`'.
 */
import { beforeEach, describe, expect, test } from 'vitest';
import type { StepWorld } from '../../src/sim/fluidSim';
import { wakeSet } from '../../src/sim/localFlow';
import { standingProto } from '../../src/sim/simReader';
import { wakeBatch, type EditedVoxels } from '../../src/sim/wake';
import { FLUID_FINITE, FLUID_LAVA, hasFluid, LAVA_SOURCE, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { isPassable } from '../../src/world/blocks/fluidRules';
import { AIR, FLUID_MODE, STONE } from '../../src/world/blocks/index';
import { bandOf, createScenarioSim, engineWorld } from '../harness/simScenarios';
import { createSimWorld, type SimWorld } from '../harness/simWorld';
import { testFloat, testRng } from '../harness/stats';

/** Stone to y 0, air over it: no water. */
const widePlane = (): SimWorld => createSimWorld({ x0: -48, y0: -4, z0: -48, w: 96, h: 24, d: 96 }, (y) => (y <= 0 ? STONE : AIR));

/** The plane with a lake one layer deep in its top: x −20 … −10, z −5 … 5. */
const lakeWorld = (): SimWorld => {
  const w = widePlane();
  for (let z = -5; z <= 5; z++) for (let x = -20; x <= -10; x++) w.setFluid(x, 0, z, WATER_SOURCE);
  w.generate();
  return w;
};

type Pos = readonly [x: number, y: number, z: number];

/** Writes each voxel's value into `w`: the batch, with what each held before. */
const written = (w: SimWorld, edits: ReadonlyArray<readonly [Pos, number]>): EditedVoxels => {
  const before = Uint32Array.from(edits, ([p]) => w.value(...p));
  for (const [p, value] of edits) w.write(...p, value);
  return {
    n: edits.length, x: Int32Array.from(edits, ([p]) => p[0]), y: Int32Array.from(edits, ([p]) => p[1]), z: Int32Array.from(edits, ([p]) => p[2]), before,
  };
};

/** The voxels `wakeBatch` visits, each once; its answer is the count of the visits. */
const wokenIn = (b: EditedVoxels, w: StepWorld): Set<string> => {
  const out = new Set<string>();
  let calls = 0;
  const n = wakeBatch(w, b, (x, y, z) => {
    out.add(`${x},${y},${z}`);
    calls++;
  });
  expect(n, 'the visits counted').toBe(calls);
  return out;
};
const woken = (b: EditedVoxels, w: SimWorld): Set<string> => wokenIn(b, engineWorld(w));

/** `w`'s engine world, which also says which sections hold no fluid, each scanned once. */
const withSections = (w: SimWorld): StepWorld => {
  const known = new Map<string, boolean>();
  const scan = (cx: number, cz: number, sy: number): boolean => {
    for (let y = Math.max(16 * sy - 64, w.box.y0); y < Math.min(16 * sy - 48, w.box.y0 + w.box.h); y++) {
      for (let z = 16 * cz; z < 16 * cz + 16; z++) {
        for (let x = 16 * cx; x < 16 * cx + 16; x++) {
          const v = w.value(x, y, z);
          if (v >= 0 && hasFluid(v & 0xFF)) return false;
        }
      }
    }
    return true;
  };
  return {
    ...engineWorld(w),
    fluidFree: (cx, cz, sy) => {
      const key = `${cx},${cz},${sy}`;
      let free = known.get(key);
      if (free === undefined) known.set(key, free = scan(cx, cz, sy));
      return free;
    },
  };
};

/** The rule as the spec states it, voxel by voxel, with no sections. */
const oracle = (b: EditedVoxels, sw: SimWorld): Set<string> => {
  const w = engineWorld(sw);
  const before = new Map<string, number>();
  for (let k = 0; k < b.n; k++) before.set(`${b.x[k]},${b.y[k]},${b.z[k]}`, b.before[k]!);
  const holds = (x: number, y: number, z: number): boolean => {
    const v = w.value(x, y, z);
    return (v >= 0 && hasFluid(v & 0xFF)) || hasFluid((before.get(`${x},${y},${z}`) ?? 0) & 0xFF);
  };
  const out = new Set<string>();
  const visit = (x: number, y: number, z: number): void => { out.add(`${x},${y},${z}`); };
  for (let k = 0; k < b.n; k++) {
    const [x, y, z, was] = [b.x[k]!, b.y[k]!, b.z[k]!, b.before[k]!];
    let near2 = false;
    let near4 = false;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dz = -4; dz <= 4; dz++) {
        for (let dx = -4; dx <= 4; dx++) {
          const flat = Math.abs(dx) + Math.abs(dz);
          if (!holds(x + dx, y + dy, z + dz)) continue;
          if (flat + Math.abs(dy) <= 2) near2 = true;
          if (flat <= 4 && (dy === 0 || dy === 1)) near4 = true;
        }
      }
    }
    if (near2) for (const [dx, dy, dz] of [[0, 0, 0], [-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]] as const) visit(x + dx, y + dy, z + dz);
    const now = w.value(x, y, z);
    const changed = isPassable(now >> 8, FLUID_MODE) !== isPassable(was >> 8, FLUID_MODE) || standingProto(w, now, x, y, z) !== standingProto(w, was, x, y, z);
    if (near4 && changed) {
      wakeSet(w, x, y, z, visit);
      wakeSet(w, x, y, z, visit, FLUID_LAVA);
    }
  }
  return out;
};

describe('what an edit batch wakes (SP7e spec §6.2)', () => {
  let w: SimWorld;
  beforeEach(() => { w = lakeWorld(); });
  /** A 5 × 3 × 5 stone house on the ground, its west wall at `x0`. */
  const build = (x0: number): EditedVoxels => {
    const cells: Array<readonly [Pos, number]> = [];
    for (let y = 1; y <= 3; y++) for (let z = -2; z <= 2; z++) for (let x = x0; x <= x0 + 4; x++) cells.push([[x, y, z], STONE << 8]);
    return written(w, cells);
  };

  test('a house 20 blocks from a lake wakes nothing', () => expect(woken(build(10), w)).toEqual(new Set()));

  test('beside it, exactly the cells within 2 steps of water, with their neighbours', () => {
    const b = build(-9); // the lake ends at x −10, one layer below the house's floor
    expect(woken(b, w)).toEqual(oracle(b, w));
    expect(woken(b, w).size).toBeGreaterThan(0);
    expect(woken(b, w).has('-5,3,0'), 'the far wall').toBe(false);
  });

  /** A plane whose only water is one source at (0, 1, 0), its flows cleared. */
  const lone = (): SimWorld => { const p = widePlane().setFluid(0, 1, 0, WATER_SOURCE); p.generate(); p.clearFlows(); return p; };
  /** One voxel written to `value`: what it wakes. */
  const one = (p: SimWorld, x: number, y: number, z: number, value: number): Set<string> => woken(written(p, [[[x, y, z], value]]), p);

  test.each([[2, 1, 0, true], [1, 2, 0, true], [0, 3, 0, true], [0, 4, 0, false], [1, 3, 1, false]])('the edge of the 25 voxels: (%i, %i, %i) wakes itself: %s', (x, y, z, near) => {
    expect(one(lone(), x, y, z, STONE << 8).has(`${x},${y},${z}`)).toBe(near);
  });

  test('the edge of the wider set: 4 steps reach the source\'s dry sides, 5 reach nothing', () => {
    expect(one(lone(), 4, 1, 0, STONE << 8)).toEqual(new Set(['-1,1,0', '1,1,0', '0,1,-1', '0,1,1']));
    expect(one(lone(), 5, 1, 0, STONE << 8)).toEqual(new Set());
  });

  /** A plane with a pool of lava 3 × 3 standing on it, x 20 … 22, and one of water, x −22 … −20 (z −1 … 1), their flows cleared. */
  const pools = (): SimWorld => {
    const p = widePlane();
    for (let z = -1; z <= 1; z++) for (let x = 20; x <= 22; x++) p.setFluid(x, 1, z, LAVA_SOURCE).setFluid(-x, 1, z, WATER_SOURCE);
    p.generate();
    p.clearFlows();
    return p;
  };
  /** A stone box 3 × 2 × 3 on the ground, its west wall at `x0`. */
  const box = (x0: number): Array<readonly [Pos, number]> => {
    const cells: Array<readonly [Pos, number]> = [];
    for (let y = 1; y <= 2; y++) for (let z = -1; z <= 1; z++) for (let x = x0; x <= x0 + 2; x++) cells.push([[x, y, z], STONE << 8]);
    return cells;
  };

  test('beside lava the wider set is 2 blocks wide, beside water 4 (SP7e spec §9.3)', () => {
    const lava = widePlane().setFluid(0, 1, 0, LAVA_SOURCE);
    lava.generate();
    lava.clearFlows();
    expect(one(lava, 3, 1, 0, STONE << 8)).toEqual(new Set());
    expect(one(lava, 2, 1, 0, STONE << 8)).toEqual(new Set([
      '2,1,0', '1,1,0', '3,1,0', '2,0,0', '2,2,0', '2,1,-1', '2,1,1', '-1,1,0', '0,1,-1', '0,1,1',
    ]));
    // Boxes nearer and farther from each pool's bank.
    const at = (x0: number): Set<string> => { const p = pools(); return woken(written(p, box(x0)), p); };
    const near = at(16);
    expect(['19,1,0', '20,1,2', '21,1,2'].map((k) => near.has(k)), '2 blocks from the lava: the sides of its lava there, no farther').toEqual([true, true, false]);
    expect(at(15), '3 blocks from the lava').toEqual(new Set());
    expect(at(-17).has('-19,1,0'), '3 blocks from the water').toBe(true);
    expect(at(-16).has('-19,1,0'), '4 blocks from the water').toBe(true);
    expect(at(-15), '5 blocks from the water').toEqual(new Set());
  });

  test('two boxes in one batch, one beside each fluid: what the two wake alone (SP7e spec §9.3)', () => {
    const alone = [box(16), box(-18)].map((cells) => { const p = pools(); return woken(written(p, cells), p); });
    for (const a of alone) expect(a.size).toBeGreaterThan(0);
    const p = pools();
    const b = written(p, [...box(16), ...box(-18)]);
    // `woken` checks that the answer is the number of visits.
    expect(woken(b, p)).toEqual(new Set([...alone[0]!, ...alone[1]!]));
    expect(woken(b, p)).toEqual(oracle(b, p));
    expect(wokenIn(b, withSections(p)), 'its dry sections skipped').toEqual(woken(b, p));
  });

  test('fluid that the batch takes away counts as before: its 7 voxels', () => {
    const seven = new Set(['0,1,0', '-1,1,0', '1,1,0', '0,0,0', '0,2,0', '0,1,-1', '0,1,1']);
    expect(one(lone(), 0, 1, 0, AIR << 8)).toEqual(seven);
    // No section holds fluid any more: what the voxel held still counts.
    const p = lone();
    const b = written(p, [[[0, 1, 0], AIR << 8]]);
    expect(wokenIn(b, withSections(p))).toEqual(seven);
  });

  test('a source taken away also wakes the dry sides of the water that saw it, though the voxel lets fluid through as before', () => {
    const p = widePlane().setFluid(0, 1, 0, WATER_SOURCE).setFluid(3, 1, 0, WATER_SOURCE);
    p.generate();
    p.clearFlows();
    expect(one(p, 0, 1, 0, AIR << 8)).toEqual(new Set([
      '0,1,0', '-1,1,0', '1,1,0', '0,0,0', '0,2,0', '0,1,-1', '0,1,1', '2,1,0', '4,1,0', '3,1,-1', '3,1,1',
    ]));
  });

  test('two groups 80 blocks apart do not read what lies between', () => {
    const p = widePlane();
    p.generate();
    const b = written(p, [[[-40, 1, 0], STONE << 8], [[40, 1, 0], STONE << 8]]);
    const inner = engineWorld(p);
    let reads = 0;
    const counted: StepWorld = { ...inner, value: (x, y, z) => { reads++; return inner.value(x, y, z); } };
    expect(wokenIn(b, counted)).toEqual(new Set());
    expect(reads).toBeLessThanOrEqual(2 * 82 + 50);
  });

  test('200 random batches agree with the oracle', () => {
    const rng = testRng(8);
    const int = (lo: number, hi: number): number => lo + Math.floor(testFloat(rng) * (hi - lo + 1));
    const values = [STONE << 8, AIR << 8, (AIR << 8) | WATER_SOURCE | FLUID_FINITE];
    let some = 0;
    for (let i = 0; i < 200; i++) {
      const p = lakeWorld();
      const cells = new Map<string, readonly [Pos, number]>();
      const n = int(1, 40);
      while (cells.size < n) {
        const at: Pos = [int(-24, 8), int(-1, 4), int(-24, 8)];
        cells.set(at.join(), [at, values[int(0, 2)]!]);
      }
      const b = written(p, [...cells.values()]);
      const got = woken(b, p);
      expect(got, `batch ${i}`).toEqual(oracle(b, p));
      expect(wokenIn(b, withSections(p)), `batch ${i}, its dry sections skipped`).toEqual(got);
      if (got.size > 0) some++;
    }
    expect(some, 'batches that wake something').toBeGreaterThan(0);
  });

  test('a sealed paste of 32,768 voxels of still water: no write, few evaluations, at rest (SP7e spec §17, task 5)', () => {
    const w = createSimWorld({ x0: -48, y0: 0, z0: -48, w: 96, h: 68, d: 96 }, () => STONE);
    w.generate();
    const n = 64 * 64 * 8;
    const b = { n, x: new Int32Array(n), y: new Int32Array(n), z: new Int32Array(n), before: new Uint32Array(n).fill(STONE << 8) };
    let i = 0;
    for (let y = 2; y < 66; y++) for (let z = -4; z < 4; z++) for (let x = -32; x < 32; x++) {
      w.write(x, y, z, (AIR << 8) | WATER_SOURCE | FLUID_FINITE);
      b.x[i] = x; b.y[i] = y; b.z[i] = z; i++;
    }
    const sim = createScenarioSim({ name: 'sealed', world: w, edits: [], seeds: [], meta: { box: bandOf(w) } });
    sim.editedBatch(b);
    let updates = 0;
    let changed = 0;
    while (sim.pendingCount() > 0 && sim.simTick < 600) { const r = sim.tick(); updates += r.updates; changed += r.changed; }
    expect([changed, sim.pendingCount()]).toEqual([0, 0]);
    expect(updates).toBeLessThanOrEqual(43_008);
  }, 60_000);
});
