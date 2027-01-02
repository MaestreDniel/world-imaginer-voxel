import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { colKey } from '../../src/core/coords';
import { resolveProfile } from '../../src/core/params/profiles';
import { seedFromInput } from '../../src/core/seed';
import { findSpawn } from '../../src/gen/column/spawn';
import { createGenContext } from '../../src/gen/context';
import { createDiffStore } from '../../src/sim/diffStore';
import { applyEdits, createEditScratch, MAX_STEP_EDITS, type Edit } from '../../src/sim/edits';
import { fluidReturns, RETURN_OWN, RETURN_TOUCH } from '../../src/sim/fluidReturn';
import { LAVA_SOURCE, NO_FLUID, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, GLASS, ICE, OPACITY, STONE, TORCH } from '../../src/world/blocks/index';
import { LADDERS, now, PROBLEMS, set, val, valueAt, WALL_TORCHES } from '../harness/editCases';
import { returnReadOf, voxels } from '../harness/lavaScenarios';
import { freshLightMismatches } from '../harness/lightCheck';
import { currentTier, metricTest } from '../harness/metric';
import { dryPasteRun, seaCutRun, sealedPasteRun, type PasteFigures } from '../harness/pasteRun';
import { referenceLight } from '../harness/refs';
import { genRegion } from '../harness/region';
import { createSimWorld, uniformSample } from '../harness/simWorld';
import { testRng } from '../harness/stats';
import { undoRunOf, type UndoRun } from '../harness/undoRun';

/**
 * L3 (SP5a spec §6.1, D26; master §6.4); E5's session part is in `editSession.metric.ts` since SP8b1 (its spec §8).
 *
 * - **L3** (`mismatches`, max 0): a `genRegion` upTo 'L' region (seed '42', the default profile, at the spawn; 6 × 6
 *   columns on the fast tier, 10 × 10 on quick and full, 1 thread, every proto kept) is edited through the sim's own
 *   `applyEdits` with the real relight, each edit in a column at least 2 from the region's edge, so every column of the
 *   edited 3 × 3 has its own 3 × 3 in the region. 100 seeded edits on the fast tier, 500 on quick and full: placing and
 *   breaking stone, glass, ice, torch, wall torch, a waterlogged ladder, water and lava, near the surface, deep and at
 *   y 318-319 (the above-world seed), a torch beside lava, breaks of earlier placements; plus 20 shaft cases spread over
 *   the run (a closed 5 × 4 × 5 room 13 to 36 blocks under the surface and a 1 × 1 shaft up from it to just under the
 *   surface voxel, carved in one batch; then the surface voxel broken, which opens a shaft of 12 to 35 blocks into the
 *   room; then stone placed back). After each batch, each column of each edited column's 3 × 3 is compared voxel by voxel with a
 *   fresh `copyLightRegion` and `lightRegion` (`mayEmit` true). After every 50th edit and the last, the edited column's
 *   3 × 3 is also compared with `referenceLight` over the 5 × 5-column box centred on it (the compared columns lie 16
 *   voxels from its opaque sides; light travels at most 14). `mismatches` counts the voxels that differ in either
 *   comparison. A refused batch or a shaft case that finds no enclosed place fails the test.
 * - **Recorded:** per tier the edit and batch counts, the relight's p50 and p95 (ms, the sim's `relightMs`) and the
 *   comparison time.
 * - **The heavy reads** (SP7e; no gate): figures written to `.out/<name>.recorded.json`, run only with the environment
 *   variable `READ_EDIT=1` or on the full tier, so CI's quick job does not grow: an undo's time (`undoRun.ts`); the
 *   two largest pastes (`pasteRun.ts`), which must meet the spec's rule (§14): away from fluid it schedules nothing, and
 *   the Chrome bench's own, still water sealed in rock, writes nothing and rests in the bench's wait; and a cut in the
 *   open sea (`pasteRun.ts`), which the ticks must close with no entry left (§6.4; `fluidReturn.test.ts` keeps a small
 *   one in CI); and what lava's return adds to the largest cut (§6.4), the classes asked of a fresh classifier, which
 *   with the largest paste's time must stay in that paste's budget of 2,000 ms (§14).
 */
const TIER = currentTier();
const FAST = TIER === 'fast';
/** L3's region side, edits and shaft cases (spec §6.1). */
const L3_SIZE = FAST ? 6 : 10;
const L3_EDITS = FAST ? 100 : 500;
const L3_SHAFTS = 20;
/** The places a shaft case tries before it fails the test. */
const SHAFT_TRIES = 1000;
/** L3's `referenceLight` comparison after every this many edits (and after the last). */
const L3_REFERENCE_EVERY = 50;

function percentile(xs: readonly number[], p: number): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]!;
}

interface L3Result {
  readonly values: Record<string, number>;
  readonly problems: string[];
}

async function measureL3(): Promise<L3Result> {
  const t0 = now();
  const params = resolveProfile('default');
  const sp = findSpawn(createGenContext(seedFromInput('42'), params));
  const cx0 = (sp.x >> 4) - (L3_SIZE >> 1);
  const cz0 = (sp.z >> 4) - (L3_SIZE >> 1);
  const region = await genRegion({ seed: '42', params, cx0, cz0, w: L3_SIZE, h: L3_SIZE, upTo: 'L', order: 'spiral', threads: 1 });
  const genSeconds = (now() - t0) / 1000;
  const store = region.view.store;
  const diffs = createDiffStore();
  const scratch = createEditScratch();
  const problems: string[] = [];
  const report = (s: string): void => {
    if (problems.length < PROBLEMS) problems.push(s);
  };
  const next = testRng(0x1a3e);
  const pickInt = (n: number): number => next() % n;
  /** The columns an edit may hit: at least 2 from the region's edge. */
  const pickColumn = (): [number, number] => [cx0 + 2 + pickInt(L3_SIZE - 4), cz0 + 2 + pickInt(L3_SIZE - 4)];
  const surface = (x: number, z: number): number => store.heightAt('worldSurface', x, z)!;

  const relightMs: number[] = [];
  let mismatches = 0;
  let referenceMismatches = 0;
  let batches = 0;
  let edits = 0;
  let voxelEdits = 0;
  let refused = 0;
  let compareMs = 0;
  let referenceMs = 0;
  let referenceBoxes = 0;
  let shaftCases = 0;
  let y319 = 0;
  let torchesBesideLava = 0;
  /** The voxels placed by the random edits, which later breaks may pick. */
  const placed: Array<[number, number, number]> = [];

  /** Runs one batch, then compares the edited columns' 3 × 3s with a fresh `lightRegion`. */
  const run = (batch: readonly Edit[], what: string): void => {
    const r = applyEdits(store, diffs, scratch, batch, now);
    batches++;
    voxelEdits += batch.length;
    if (r.refused !== null) {
      refused++;
      if (problems.length < PROBLEMS) problems.push(`${what}: refused '${r.refused}'`);
      return;
    }
    if (batch.length === 1) relightMs.push(r.relightMs);
    const t = now();
    const cols = new Set(batch.map((e) => colKey(e.x >> 4, e.z >> 4)));
    mismatches += freshLightMismatches(store, cols, report, what);
    compareMs += now() - t;
  };

  /** The edited column's 3 × 3 against `referenceLight` over the 5 × 5-column box centred on it. */
  const reference = (cx: number, cz: number, what: string): void => {
    const t = now();
    referenceBoxes++;
    const x0 = 16 * (cx - 2);
    const z0 = 16 * (cz - 2);
    const side = 80;
    const ref = referenceLight({ x0, z0, w: side, h: side }, (x, y, z) => store.blockAt(x, y, z), (x, y, z) => store.fluidAt(x, y, z));
    let n = 0;
    for (let z = z0 + 16; z < z0 + 64; z++) {
      for (let x = x0 + 16; x < x0 + 64; x++) {
        for (let y = -64; y < 320; y++) {
          const got = store.lightAt(x, y, z);
          const want = ref[((y + 64) * side + (z - z0)) * side + (x - x0)]!;
          if (got === want) continue;
          n++;
          if (problems.length < PROBLEMS) problems.push(`${what}: (${x}, ${y}, ${z}) light ${got >> 4}/${got & 15} ≠ referenceLight ${want >> 4}/${want & 15} (sky/block)`);
        }
      }
    }
    referenceMismatches += n;
    mismatches += n;
    referenceMs += now() - t;
  };

  /** A place or a break at (x, y, z): `value` written over whatever is there now. */
  const one = (x: number, y: number, z: number, value: number, what: string): void => {
    run([set(x, y, z, value, valueAt(store, x, y, z))], what);
  };

  const solid = (x: number, y: number, z: number): boolean => OPACITY[store.blockAt(x, y, z)]! === 15 && store.fluidAt(x, y, z) === NO_FLUID;

  /** A shaft case (spec §6.1): carve a closed room and a capped shaft, open the cap, close it. */
  const shaft = (): void => {
    for (let attempt = 0; attempt < SHAFT_TRIES; attempt++) {
      const [cx, cz] = pickColumn();
      const x = 16 * cx + 2 + pickInt(12);
      const z = 16 * cz + 2 + pickInt(12);
      const cap = surface(x, z) - 1;
      const roomTop = cap - 12 - pickInt(24);
      if (roomTop - 4 < -63) continue;
      // Enclosed: the room grown by one and the shaft with its cap are opaque and dry.
      let ok = solid(x, cap, z);
      for (let y = roomTop + 1; ok && y < cap; y++) ok = solid(x, y, z);
      for (let dz = -3; ok && dz <= 3; dz++) {
        for (let dx = -3; ok && dx <= 3; dx++) {
          for (let y = roomTop - 4; ok && y <= roomTop + 1; y++) ok = solid(x + dx, y, z + dz);
        }
      }
      if (!ok) continue;
      const carve: Edit[] = [];
      for (let y = roomTop - 3; y <= roomTop; y++) {
        for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) carve.push(set(x + dx, y, z + dz, val(AIR), valueAt(store, x + dx, y, z + dz)));
      }
      for (let y = roomTop + 1; y < cap; y++) carve.push(set(x, y, z, val(AIR), valueAt(store, x, y, z)));
      run(carve, `shaft ${shaftCases} at (${x}, ${cap}, ${z}): carved`);
      one(x, cap, z, val(AIR), `shaft ${shaftCases} at (${x}, ${cap}, ${z}): opened`);
      one(x, cap, z, val(STONE), `shaft ${shaftCases} at (${x}, ${cap}, ${z}): closed`);
      shaftCases++;
      return;
    }
    if (problems.length < PROBLEMS) problems.push(`shaft case ${shaftCases}: no enclosed place in ${SHAFT_TRIES} tries`);
  };

  const PLACE: ReadonlyArray<() => number> = [
    () => val(STONE), () => val(GLASS), () => val(ICE), () => val(TORCH),
    () => val(WALL_TORCHES[pickInt(4)]!), () => val(LADDERS[pickInt(4)]!, WATER_SOURCE),
    () => val(AIR, WATER_SOURCE), () => val(AIR, LAVA_SOURCE),
  ];
  const randomPlace = (): number => PLACE[pickInt(PLACE.length)]!();
  const shaftEvery = L3_EDITS / L3_SHAFTS;

  for (let n = 0; n < L3_EDITS; n++) {
    if (n % shaftEvery === 0) shaft();
    const [cx, cz] = pickColumn();
    const x = 16 * cx + pickInt(16);
    const z = 16 * cz + pickInt(16);
    const s = surface(x, z);
    const kind = pickInt(20);
    let at: [number, number] = [cx, cz];
    if (kind < 8) {
      const y = Math.min(319, s + pickInt(3));
      one(x, y, z, randomPlace(), `edit ${n}: place at (${x}, ${y}, ${z})`);
      placed.push([x, y, z]);
    } else if (kind < 13) {
      if (placed.length > 0 && pickInt(2) === 0) {
        const [px, py, pz] = placed.splice(pickInt(placed.length), 1)[0]!;
        one(px, py, pz, val(AIR), `edit ${n}: break the placed (${px}, ${py}, ${pz})`);
        at = [px >> 4, pz >> 4];
      } else {
        const y = Math.max(-64, s - 1 - pickInt(4));
        one(x, y, z, val(AIR), `edit ${n}: break at (${x}, ${y}, ${z})`);
      }
    } else if (kind < 15) {
      const y = -60 + pickInt(Math.max(1, s + 60));
      const value = pickInt(2) === 0 ? val(AIR) : randomPlace();
      one(x, y, z, value, `edit ${n}: deep at (${x}, ${y}, ${z})`);
    } else if (kind < 17) {
      const y = 318 + pickInt(2);
      y319++;
      one(x, y, z, pickInt(3) === 0 ? val(AIR) : randomPlace(), `edit ${n}: top at (${x}, ${y}, ${z})`);
    } else {
      // A torch beside lava: lava first, then the torch beside it in the same column: east of it, or west on the
      // column's east edge.
      const lx = x - 16 * cx;
      const tx = lx === 15 ? x - 1 : x + 1;
      const y = Math.min(319, s);
      one(x, y, z, val(AIR, LAVA_SOURCE), `edit ${n}: lava at (${x}, ${y}, ${z})`);
      one(tx, y, z, val(TORCH), `edit ${n}: torch beside lava at (${tx}, ${y}, ${z})`);
      torchesBesideLava++;
    }
    edits++;
    if ((n + 1) % L3_REFERENCE_EVERY === 0 || n === L3_EDITS - 1) reference(at[0], at[1], `edit ${n}: referenceLight`);
  }

  return {
    problems,
    values: {
      mismatches,
      referenceMismatches,
      edits,
      batches,
      voxelEdits,
      refused,
      shaftCases,
      shaftsMissing: L3_SHAFTS - shaftCases,
      editsAtTop: y319,
      torchesBesideLava,
      referenceBoxes,
      relightP50Ms: percentile(relightMs, 0.5),
      relightP95Ms: percentile(relightMs, 0.95),
      compareSeconds: Math.round(compareMs) / 1000,
      referenceSeconds: Math.round(referenceMs) / 1000,
      genSeconds: Math.round(genSeconds * 1000) / 1000,
      seconds: Math.round(now() - t0) / 1000,
    },
  };
}

metricTest('L3', ['mismatches'], async () => {
  const m = await measureL3();
  expect.soft(m.problems, `L3 (tier ${TIER}): first ${PROBLEMS} problems of ${m.values.mismatches} mismatches, ${m.values.refused} refusals, ${m.values.shaftsMissing} shafts missing`).toEqual([]);
  return m.values;
});

/** The heavy reads (SP7e): only when asked for, or on the full tier; never in CI's quick jobs. */
const READ_EDIT = process.env.READ_EDIT === '1' || TIER === 'full';
test.runIf(READ_EDIT)('recorded: an undo over 9 and 22 columns, dry and beside water (SP7e spec §6.2)', async () => {
  const out: Record<string, UndoRun> = {};
  for (const columns of [9, 22] as const) for (const fluidNear of [false, true]) out[`${columns}${fluidNear ? 'wet' : 'dry'}`] = await undoRunOf({ columns, fluidNear });
  mkdirSync('test/metrics/.out', { recursive: true });
  writeFileSync('test/metrics/.out/undo.recorded.json', JSON.stringify(out, null, 2));
  for (const r of Object.values(out)) expect(r.edits).toBeGreaterThan(0);
}, 300_000);

/** The largest pastes' figures, each test's own, written whole after each. */
const pastes: Record<string, PasteFigures> = {};
const recordPaste = (name: string, figures: PasteFigures): void => {
  pastes[name] = figures;
  mkdirSync('test/metrics/.out', { recursive: true });
  writeFileSync('test/metrics/.out/paste.recorded.json', JSON.stringify(pastes, null, 2));
};

test.runIf(READ_EDIT)('recorded: the largest dry paste', async () => {
  const r = await dryPasteRun();
  recordPaste('dry', r);
  expect(r.edits).toBe(MAX_STEP_EDITS);
  // Not 0: the wake test is wrong, and nothing is built on it before it is mended (SP7e spec §14).
  expect(r.scheduled).toBe(0);
}, 300_000);

test.runIf(READ_EDIT)('recorded: the largest sealed paste', async () => {
  const r = await sealedPasteRun();
  recordPaste('sealed', r);
  expect(r.edits).toBe(MAX_STEP_EDITS);
  expect([r.changed, r.pending, r.parked]).toEqual([0, 0, 0]);
  expect(r.updates).toBeGreaterThanOrEqual(MAX_STEP_EDITS);
  // The box's 32,768 cells and the 10,240 round them, each once.
  expect(r.updates).toBeLessThanOrEqual(43_008);
  expect(r.ticks).toBeLessThanOrEqual(600);
}, 300_000);

/**
 * Open sea of seed '42', the default profile: the first chunk, in a spiral from (0, 0), whose 3 × 3 chunks hold untouched
 * water sources in every column from one top layer (y 63) down 16 more.
 */
const SEA_CUT = { cx: -61, cz: -52, top: 63 } as const;

test.runIf(READ_EDIT)('a 16 × 16 × 16 cut in the open sea closes with nothing saved (SP7e spec §6.4)', async () => {
  const run = await seaCutRun(SEA_CUT);
  mkdirSync('test/metrics/.out', { recursive: true });
  writeFileSync('test/metrics/.out/seaCut.recorded.json', JSON.stringify({ ...SEA_CUT, ...run }, null, 2));
  expect(run.notSea, 'the place is still open sea').toBe(0);
  expect([run.pending, run.parked], 'at rest').toEqual([0, 0]);
  expect(run.entries, 'nothing saved').toBe(0);
}, 300_000);

test.runIf(READ_EDIT)('EDIT recorded: what lava\'s return adds to the largest cut', () => {
  // Lava of the caves (its cave byte set, so each column's class is a search), in a rim of stone.
  const world = createSimWorld({ x0: 0, y0: 0, z0: 0, w: 64, h: 48, d: 64 }, () => STONE);
  for (const [x, y, z] of voxels([1, 1, 1, 63, 47, 63])) world.setFluid(x, y, z, LAVA_SOURCE).setCave(x, y, z, 1);
  world.generate();
  const classOf = world.classify(uniformSample({ lakeMask: 0, surfaceWaterLevel: 63 }));
  const cells = [...voxels([16, 8, 16, 48, 40, 48])];
  const axis = (a: 0 | 1 | 2): Int32Array => Int32Array.from(cells, (p) => p[a]);
  const read = returnReadOf(world, cells, () => val(AIR), classOf);
  const emptied = { n: cells.length, x: axis(0), y: axis(1), z: axis(2), rules: new Uint8Array(cells.length).fill(RETURN_OWN | RETURN_TOUCH) };
  const t = now();
  const back = fluidReturns(emptied, read);
  const ms = now() - t;
  mkdirSync('test/metrics/.out', { recursive: true });
  writeFileSync('test/metrics/.out/EDIT.lavaReturn.json', JSON.stringify({ cells: cells.length, ms }, null, 2));
  expect(cells.length).toBe(MAX_STEP_EDITS);
  expect(back, 'every cell is lava again').toEqual(new Uint8Array(MAX_STEP_EDITS).fill(1));
}, 300_000);
