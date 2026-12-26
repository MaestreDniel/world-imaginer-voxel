/**
 * SP7e's F1 and F3 cases, on array worlds; quick and full only (fast registers a skipped test), in CI's `persist-render`.
 *
 * - **`F1.dryRest`** (`.out/F1.dryRest.json`, max 0; SP7e spec §7.3, Task 20): the voxels of 1/8 or 2/8 at rest that could
 *   dry and did not, summed over `DRY_BASINS` (`dryScenarios.ts`), each run until no timer is left or its limit passes;
 *   full adds `lakeRimWide`. Beside it every run must end within its limit, and each basin's end is checked against the
 *   spec's table (§7.2): all its water left, or none. Every run is in `.out/F1.dryRuns.json`, `expected` the table's word
 *   and `left` the eighths left.
 * - **The bucket's film** (Task 21; SP7e spec §7.5), only with `READ_FILM=1` and only recorded (`.out/film.recorded.json`):
 *   buckets poured on a big lake's bank, left alone or taken back 3 s later, with drying off and on; how many cases still
 *   hold water a minute after they came to rest, and when the last film goes. It decided `GATHER_RADIUS`.
 * - **The cut cave stream under load** and **F2 without drying** (Task 25; SP7e spec §9.7), only with `READ_STREAM=1` and
 *   only recorded (`.out/cutStream.recorded.json`, `.out/F2.noDrying.recorded.json`): how long a cave stream cut by a stone
 *   takes to pull back, alone and while 3,072 voxels of small water fall to its north (also in a region wide enough to
 *   hold them all); and F2's quick flood with `drying` null beside the same flood as shipped, to its first rest and until
 *   its last film has dried.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { colKeyCx, colKeyCz } from '../../src/core/coords';
import { applyEdits, createEditScratch, generatedAt, type Edit, type EditHooks } from '../../src/sim/edits';
import { voxelClass } from '../../src/sim/fluidSim';
import { CLASS_FINITE, CLASS_PERMANENT } from '../../src/sim/permanence';
import { GATHER_RADIUS } from '../../src/sim/simLimits';
import { FLUID_FINITE, FLUID_WATER, fluidType, hasFluid, volumeOf, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { isPassable } from '../../src/world/blocks/fluidRules';
import { AIR, STONE } from '../../src/world/blocks/index';
import { DRY_BASINS, runDry, type DryBasin, type DryRun } from '../harness/dryScenarios';
import { currentTier, metricTest } from '../harness/metric';
import {
  assertDecoratedReads, F2_QUICK_FLOOD, floodRunOf, isWater, lakeRimWide, runFlood, storeSimRunOf, type FloodFigures, type StoreSimRun,
} from '../harness/simScenarios';

const OUT_DIR = fileURLToPath(new URL('./.out/', import.meta.url));
/** The eighths of `lakeRimWide`'s lake, 60 × 12 × 3 full voxels. */
const LAKE_RIM_WIDE_EIGHTHS = 17_280;

type Pos = readonly [x: number, y: number, z: number];

/** The region round the bank SP7d measured, and that bank's middle and lake level. */
const FILM_REGION = { seed: '42', profile: 'floating_islands', cx0: -20, cz0: -3, w: 11, h: 11, workerDir: 'filmRegionWorker', disc: null } as const;
const FILM_BANK = { x0: -252, x1: -236, z0: 32, z1: 48, x: -243, z: 40, lakeY: 120, reach: 4 } as const;
const FILM_POURS = 75;
const FILM_TAKES = 122;
/** Ticks between a pour and its take, and between the last movement and the read; the most a case may move for. */
const FILM_TAKE_TICKS = 60;
const FILM_READ_TICKS = 1_200;
const FILM_REST_MAX = 8_000;
/** How far from the bank a voxel is read, in blocks along each axis. */
const FILM_BOX = 12;

/** A case at its read: the eighths left, 0 when dry, and the voxels that hold them. */
interface FilmRead {
  readonly eighths: number;
  readonly at: ReadonlyArray<readonly [x: number, y: number, z: number, eighths: number]>;
  /** The ticks from the last movement to the last eighth that dried (0: none did), and the eighths left when no timer runs any more. */
  readonly driedAfter: number;
  readonly eighthsAtEnd: number;
}

/** The film's cases on one engine: each starts and ends on the region as generated (`restore`). */
function filmCases(run: StoreSimRun): {
  readonly banks: () => Pos[];
  /** Pours a bucket on `bank`, takes at the voxel `aim` picks 60 ticks later (null: no take), and reads; null when `aim` finds none. */
  readonly read: (bank: Pos, aim: ((poured: Pos) => Pos | null) | null) => FilmRead | null;
  /** The poured voxel, while it holds water: a pour beside a drop runs off it whole, and a take finds nothing there. */
  readonly pouredWet: (poured: Pos) => Pos | null;
  /** The `n`th nearest (from 0) other voxel of small water that the pour wetted. */
  readonly otherWet: (n: number) => (poured: Pos) => Pos | null;
} {
  const { sim, diffs, perm, view: { store } } = run;
  const scratch = createEditScratch();
  const value = (x: number, y: number, z: number): number => (store.blockAt(x, y, z) << 8) | store.fluidAt(x, y, z);
  const generated = (x: number, y: number, z: number): number => {
    const g = store.generated(x >> 4, z >> 4);
    if (g === null) throw new Error(`the film's read: column (${x >> 4}, ${z >> 4}) is not in the region`);
    return generatedAt(g, x, y, z);
  };
  const reading = <T>(f: () => T): T => {
    store.enterRead();
    try {
      return f();
    } finally {
      store.exitRead();
    }
  };
  const currentClass = (x: number, y: number, z: number): number => voxelClass(value(x, y, z), generated(x, y, z), perm.classOf, x, y, z);

  /** A click as the sim's worker applies it: `StoreSimRun.edit` has no `currentClass`, without which a take gathers nothing. */
  const click = (e: Edit): void => {
    const cols = new Set<number>();
    const hooks: EditHooks = { written: (b) => { sim.editedBatch(b, cols); }, standingClass: perm.classOf, currentClass };
    sim.closeStep();
    const r = applyEdits(store, diffs, scratch, [e], () => performance.now(), hooks);
    if (r.refused !== null) throw new Error(`the film's click at ${e.x}, ${e.y}, ${e.z} was refused (${r.refused})`);
    if (cols.size > 0) diffs.markDirty(cols);
  };
  /** Runs on to tick `to`, skipping the empty ticks before a timer of drying as the game's loop does. */
  const runTo = (to: number): void => {
    while (sim.simTick < to) {
      const timer = sim.nextTimer();
      if (sim.nextDue() === -1) sim.skipTo(timer === -1 ? to : Math.min(to, timer - 1));
      if (sim.simTick < to) run.tick();
    }
  };
  const toRest = (): void => {
    const limit = sim.simTick + FILM_REST_MAX;
    while (sim.nextDue() !== -1) {
      if (sim.simTick >= limit) throw new Error(`the film's case is not at rest after ${FILM_REST_MAX} ticks`);
      run.tick();
    }
  };
  /** The voxels within `FILM_BOX` of `bank` that differ from the generated value, and what they hold. */
  const changed = ([bx, by, bz]: Pos): Array<readonly [x: number, y: number, z: number, value: number]> => reading(() => {
    const out: Array<readonly [number, number, number, number]> = [];
    for (let y = by - FILM_BOX; y <= by + FILM_BOX; y++) {
      for (let z = bz - FILM_BOX; z <= bz + FILM_BOX; z++) {
        for (let x = bx - FILM_BOX; x <= bx + FILM_BOX; x++) {
          const v = value(x, y, z);
          if (v !== generated(x, y, z)) out.push([x, y, z, v]);
        }
      }
    }
    return out;
  });
  /** Puts every voxel the case changed back to its generated value, near `bank` or not, and drops every tick and timer. */
  const restore = (bank: Pos): void => {
    sim.closeStep();
    const voxels = new Map<string, Pos>();
    for (const [x, y, z] of changed(bank)) voxels.set(`${x},${y},${z}`, [x, y, z]);
    for (const key of diffs.columns()) {
      const d = diffs.columnDiff(colKeyCx(key), colKeyCz(key))!;
      for (let i = 0; i < d.value.length; i++) {
        const x = 16 * colKeyCx(key) + (d.idx[i]! & 15);
        const y = 16 * d.sy[i]! - 64 + (d.idx[i]! >> 8);
        const z = 16 * colKeyCz(key) + ((d.idx[i]! >> 4) & 15);
        voxels.set(`${x},${y},${z}`, [x, y, z]);
      }
    }
    const back = reading(() => [...voxels.values()].map(([x, y, z]): Edit => ({ x, y, z, op: 'set', value: generated(x, y, z), expect: value(x, y, z) })));
    if (back.length > 0) run.edit(back);
    sim.dropAllTicks();
    if (changed(bank).length > 0 || !diffs.columns().next().done) throw new Error(`the film's case at ${bank.join(', ')} left the world changed`);
    // Each case starts on the water's grid, so its steps do not depend on the case before.
    runTo(5 * Math.ceil(sim.simTick / 5));
  };

  return {
    banks: () => reading(() => {
      const { x0, x1, z0, z1, x: mx, z: mz, lakeY, reach } = FILM_BANK;
      const lake = (x: number, z: number): boolean => {
        const v = value(x, lakeY, z);
        return fluidType(v & 0xFF) === FLUID_WATER && currentClass(x, lakeY, z) === CLASS_PERMANENT;
      };
      const out: Pos[] = [];
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const y = store.heightAt('worldSurface', x, z)! - 1;
          const top = value(x, y, z);
          if (isPassable(top >> 8) || hasFluid(top & 0xFF) || value(x, y + 1, z) !== AIR << 8 || value(x, y + 2, z) !== AIR << 8) continue;
          let near = false;
          for (let dx = -reach; dx <= reach && !near; dx++) {
            const dzMax = reach - Math.abs(dx);
            for (let dz = -dzMax; dz <= dzMax && !near; dz++) near = lake(x + dx, z + dz);
          }
          if (near) out.push([x, y, z]);
        }
      }
      const far = ([x, , z]: Pos): number => (x - mx) ** 2 + (z - mz) ** 2;
      return out.sort((a, b) => far(a) - far(b) || a[0] - b[0] || a[2] - b[2]);
    }),
    read: (bank, aim) => {
      const [x, , z] = bank;
      const y = bank[1] + 1;
      click({ x, y, z, op: 'set', value: (AIR << 8) | WATER_SOURCE | FLUID_FINITE, expect: AIR << 8, looseFluid: true });
      let missed = false;
      if (aim !== null) {
        runTo(sim.simTick + FILM_TAKE_TICKS);
        sim.closeStep();
        const at = aim([x, y, z]);
        if (at === null) missed = true;
        else click({ x: at[0], y: at[1], z: at[2], op: 'set', value: AIR << 8, expect: value(...at), looseFluid: true, bucket: 'take' });
      }
      const wetNow = (): Array<readonly [number, number, number, number]> => changed(bank).filter((c) => fluidType(c[3] & 0xFF) === FLUID_WATER)
        .map(([wx, wy, wz, v]) => [wx, wy, wz, volumeOf(v & 0xFF)] as const);
      const sum = (w: FilmRead['at']): number => w.reduce((n, c) => n + c[3], 0);
      let at: FilmRead['at'] = [];
      let driedAfter = 0;
      if (!missed) {
        toRest();
        const rest = sim.simTick;
        const readAt = rest + FILM_READ_TICKS;
        // On past the read until no timer runs: a film still there may yet dry.
        for (let read = false; !read || sim.nextDue() !== -1 || sim.nextTimer() !== -1;) {
          const before = sim.evaporated;
          const next = sim.nextDue() !== -1 ? sim.simTick + 1 : sim.nextTimer() === -1 ? readAt : sim.nextTimer();
          runTo(read ? next : Math.min(next, readAt));
          if (sim.evaporated > before) driedAfter = sim.simTick - rest;
          if (!read && sim.simTick === readAt) {
            sim.closeStep();
            at = wetNow();
            read = true;
          }
        }
      }
      const eighthsAtEnd = sum(wetNow());
      if (sim.parkedCount() > 0) throw new Error(`the film's case at ${bank.join(', ')} parked ticks: the region needs another ring`);
      restore(bank);
      return missed ? null : { eighths: sum(at), at, driedAfter, eighthsAtEnd };
    },
    pouredWet: (poured) => (hasFluid(value(...poured) & 0xFF) ? poured : null),
    otherWet: (n) => ([px, py, pz]) => {
      const far = ([x, y, z]: Pos): number => (x - px) ** 2 + (y - py) ** 2 + (z - pz) ** 2;
      const wet = changed([px, py - 1, pz]).filter(([x, y, z, v]) => fluidType(v & 0xFF) === FLUID_WATER && far([x, y, z]) > 0
        && reading(() => currentClass(x, y, z)) === CLASS_FINITE).map(([x, y, z]): Pos => [x, y, z]);
      wet.sort((a, b) => far(a) - far(b) || a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
      return wet[n] ?? null;
    },
  };
}

/** The region of the review link `wallFront5`, whose cave stream STREAM_CUT cuts. */
const STREAM_REGION = { seed: '42', profile: 'cave_heavy', cx0: -16, cz0: -9, w: 17, h: 17, workerDir: 'streamRegionWorker', disc: null } as const;
/** Six rings more: in STREAM_REGION the load runs to the edge, parks there and weighs less; here nothing parks. */
const STREAM_REGION_WIDE = { ...STREAM_REGION, cx0: -22, cz0: -15, w: 29, h: 29 } as const;
const STREAM_CUT = [-107, 62, -27] as const;
/** The load's columns, its layers and how far its floor stands above their highest block: 16 × 12 × 16 voxels. */
const STREAM_LOAD = { x0: -115, x1: -100, z0: -63, z1: -48, layers: 12, above: 8 } as const;
const STREAM_LOAD_VOXELS = 3_072;
/** Ticks between the pour and the stone, the most a run may take after the stone, and between two points of the curve. */
const STREAM_LEAD_TICKS = 40;
const STREAM_MAX_TICKS = 60_000;
const STREAM_CURVE_TICKS = 1_000;

/** A cut stream's run, its ticks counted from the stone; null: not within `STREAM_MAX_TICKS`. */
interface StreamRun {
  readonly ticks: number;
  /** Nothing pending at the stop, the ticks parked there (their classes lack data past the region's edge), and the first tick with nothing pending. */
  readonly atRest: boolean;
  readonly parked: number;
  readonly firstRest: number | null;
  readonly halfDry: number | null;
  readonly allDry: number | null;
  /** Every `STREAM_CURVE_TICKS` and at the stop: the voxels of the stretch still wet, and the engine's pending ones. */
  readonly curve: ReadonlyArray<{ readonly tick: number; readonly wet: number; readonly pending: number }>;
  /** The stretch's wet voxels at the stop, of them those that hold small water. */
  readonly wetAtEnd: number;
  readonly smallAtEnd: number;
  readonly updates: number;
  readonly deferredMax: number;
  readonly evaporated: number;
  readonly seconds: number;
}

const streamValue = ({ view: { store } }: StoreSimRun, [x, y, z]: Pos): number => (store.blockAt(x, y, z) << 8) | store.fluidAt(x, y, z);

/** Puts the stone on the stream, as a click does. */
function cutStream(run: StoreSimRun): void {
  const [x, y, z] = STREAM_CUT;
  const seen = streamValue(run, STREAM_CUT);
  if (!isWater(seen)) throw new Error('the cut stream: no water where the stone goes');
  run.edit([{ x, y, z, op: 'set', value: STONE << 8, expect: seen, looseFluid: true }]);
}

/** Pours the load, small full voxels that wake as a paste's; its floor's height. */
function pourLoad(run: StoreSimRun): number {
  const { x0, x1, z0, z1, layers, above } = STREAM_LOAD;
  let top = -Infinity;
  for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) top = Math.max(top, run.view.store.heightAt('worldSurface', x, z)! - 1);
  const floor = top + above;
  const edits: Edit[] = [];
  for (let y = floor; y < floor + layers; y++) {
    for (let z = z0; z <= z1; z++) {
      for (let x = x0; x <= x1; x++) edits.push({ x, y, z, op: 'set', value: (AIR << 8) | WATER_SOURCE | FLUID_FINITE, expect: AIR << 8, still: true });
    }
  }
  expect(edits.length, 'the load\'s voxels').toBe(STREAM_LOAD_VOXELS);
  run.edit(edits);
  return floor;
}

/** The voxels generated wet that are dry now, the stone's left out: the stretch that pulled back. */
function pulledBack(run: StoreSimRun): Pos[] {
  const { diffs, view: { store } } = run;
  const out: Pos[] = [];
  store.enterRead();
  try {
    for (const key of diffs.columns()) {
      const cx = colKeyCx(key);
      const cz = colKeyCz(key);
      const d = diffs.columnDiff(cx, cz)!;
      const g = store.generated(cx, cz)!;
      for (let i = 0; i < d.value.length; i++) {
        const at: Pos = [16 * cx + (d.idx[i]! & 15), 16 * d.sy[i]! - 64 + (d.idx[i]! >> 8), 16 * cz + ((d.idx[i]! >> 4) & 15)];
        if (at.every((c, k) => c === STREAM_CUT[k])) continue;
        if (isWater(generatedAt(g, ...at)) && !hasFluid(d.value[i]! & 0xFF)) out.push(at);
      }
    }
  } finally {
    store.exitRead();
  }
  return out;
}

/** Runs on from the stone until nothing is pending and `stretch` is dry or no timer is left that could dry it. */
function runStream(run: StoreSimRun, stretch: readonly Pos[]): StreamRun {
  const { sim } = run;
  const wetNow = (): Pos[] => stretch.filter((at) => isWater(streamValue(run, at)));
  const curve: Array<{ tick: number; wet: number; pending: number }> = [];
  let ticks = 0;
  let firstRest: number | null = null;
  let halfDry: number | null = null;
  let allDry: number | null = null;
  let updates = 0;
  let deferredMax = 0;
  const t0 = performance.now();
  while (ticks < STREAM_MAX_TICKS) {
    const r = run.tick();
    ticks++;
    updates += r.updates;
    deferredMax = Math.max(deferredMax, r.deferred);
    const wet = wetNow().length;
    if (stretch.length > 0) {
      if (2 * wet <= stretch.length) halfDry ??= ticks;
      if (wet === 0) allDry ??= ticks;
    }
    if (ticks % STREAM_CURVE_TICKS === 0) curve.push({ tick: ticks, wet, pending: sim.pendingCount() });
    if (sim.pendingCount() > 0) continue;
    firstRest ??= ticks;
    if (wet === 0 || sim.nextTimer() === -1) break;
  }
  const seconds = (performance.now() - t0) / 1000;
  sim.closeStep();
  assertDecoratedReads(run, 'the cut stream');
  const left = wetNow();
  curve.push({ tick: ticks, wet: left.length, pending: sim.pendingCount() });
  return {
    ticks, atRest: sim.pendingCount() === 0, parked: sim.parkedCount(), firstRest, halfDry, allDry, curve, wetAtEnd: left.length,
    smallAtEnd: left.filter((at) => (streamValue(run, at) & FLUID_FINITE) !== 0).length, updates, deferredMax, evaporated: sim.evaporated, seconds,
  };
}

const tier = currentTier();
if (tier === 'fast') test.skip('SP7e\'s sim cases run on quick and full', () => {});
else {
  metricTest('F1', ['dryRest'], () => {
    const runs: Array<{ name: string; expected: DryBasin['left'] | null; startEighths: number } & DryRun> = [];
    for (const { make, startEighths, left: expected } of DRY_BASINS) {
      const s = make();
      const r = runDry(s, startEighths);
      expect.soft([r.left, r.evaporated], `${s.name}: left, evaporated`).toEqual(expected === 'all' ? [startEighths, 0] : [0, startEighths]);
      runs.push({ name: s.name, expected, startEighths, ...r });
    }
    if (tier === 'full') runs.push({ name: 'lakeRimWide', expected: null, startEighths: LAKE_RIM_WIDE_EIGHTHS, ...runDry(lakeRimWide(), LAKE_RIM_WIDE_EIGHTHS) });
    for (const r of runs) expect.soft(r.done, `${r.name}: in time`).toBe(true);
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(join(OUT_DIR, 'F1.dryRuns.json'), `${JSON.stringify({ id: 'F1', tier, runs }, null, 2)}\n`);
    return { dryRest: runs.reduce((n, r) => n + r.thin, 0) };
  }, 600_000, { outName: 'F1.dryRest' });

  test.runIf(process.env.READ_FILM === '1')('the bucket\'s film on a lake\'s bank, recorded', async () => {
    type Case = 'pours' | 'takeSame' | 'takeOther';
    const pass = (run: StoreSimRun, only: readonly Pos[] | null): { banks: Pos[]; dry: number; reads: Record<Case, FilmRead[]> } => {
      const cases = filmCases(run);
      const reads: Record<Case, FilmRead[]> = { pours: [], takeSame: [], takeOther: [] };
      const banks: Pos[] = [];
      let dry = 0;
      for (const bank of only ?? cases.banks()) {
        if (banks.length === FILM_POURS) break;
        const alone = cases.read(bank, null)!;
        // Without drying a pour always leaves water on a bank: where it does not, the place is none.
        if (only === null && alone.eighths === 0) {
          dry++;
          continue;
        }
        banks.push(bank);
        reads.pours.push(alone);
        const same = cases.read(bank, cases.pouredWet);
        if (same !== null) reads.takeSame.push(same);
      }
      // The nearest other voxel on every bank, then the second nearest, until a round finds none.
      for (let n = 0, found = true; found && reads.takeOther.length < FILM_TAKES; n++) {
        found = false;
        for (const bank of banks) {
          if (reads.takeOther.length === FILM_TAKES) break;
          const r = cases.read(bank, cases.otherWet(n));
          if (r === null) continue;
          found = true;
          reads.takeOther.push(r);
        }
      }
      assertDecoratedReads(run, 'the bucket\'s film');
      return { banks, dry, reads };
    };
    const without = pass(await storeSimRunOf({ ...FILM_REGION, drying: null }), null);
    const dried = pass(await storeSimRunOf(FILM_REGION), without.banks);
    const wet = (reads: readonly FilmRead[]): number => reads.filter((r) => r.eighths > 0).length;
    const figure = (c: Case): Record<'n' | 'wet' | 'wetNoDrying' | 'wetAtEnd' | 'driedAfterMax', number> => ({
      n: dried.reads[c].length, wet: wet(dried.reads[c]), wetNoDrying: wet(without.reads[c]),
      wetAtEnd: dried.reads[c].filter((r) => r.eighthsAtEnd > 0).length, driedAfterMax: Math.max(...dried.reads[c].map((r) => r.driedAfter)),
    });
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(join(OUT_DIR, 'film.recorded.json'), `${JSON.stringify({
      banks: without.banks.length, leftOut: without.dry, pours: figure('pours'), takeSame: figure('takeSame'), takeOther: figure('takeOther'), radius: GATHER_RADIUS,
      places: without.banks, reads: { drying: dried.reads, noDrying: without.reads },
    }, null, 2)}\n`);
    expect(without.reads.pours.length, 'some banks').toBeGreaterThan(0);
    for (const c of ['takeSame', 'takeOther'] as const) expect(dried.reads[c].length, `${c}: the same takes in both passes`).toBe(without.reads[c].length);
  }, 1_800_000);

  test.runIf(process.env.READ_STREAM === '1')('the cut cave stream under load, recorded', async () => {
    const quiet = await storeSimRunOf(STREAM_REGION);
    cutStream(quiet);
    const alone = runStream(quiet, []);
    const stretch = pulledBack(quiet);
    const loadedOn = async (region: typeof STREAM_REGION | typeof STREAM_REGION_WIDE): Promise<StreamRun & { readonly floor: number }> => {
      const run = await storeSimRunOf(region);
      const floor = pourLoad(run);
      for (let t = 0; t < STREAM_LEAD_TICKS; t++) run.tick();
      cutStream(run);
      return { floor, ...runStream(run, stretch) };
    };
    const underLoad = await loadedOn(STREAM_REGION);
    const underLoadWide = await loadedOn(STREAM_REGION_WIDE);
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(join(OUT_DIR, 'cutStream.recorded.json'), `${JSON.stringify({
      cut: STREAM_CUT, load: { ...STREAM_LOAD, voxels: STREAM_LOAD_VOXELS, leadTicks: STREAM_LEAD_TICKS }, limit: STREAM_MAX_TICKS,
      stretch: stretch.length, alone, underLoad, underLoadWide, places: stretch,
    }, null, 2)}\n`);
    expect([alone.atRest, alone.parked], 'alone, at rest').toEqual([true, 0]);
    expect(underLoadWide.parked, 'under load, the wide region holds it all').toBe(0);
    expect(stretch.length, 'the stream pulls back').toBeGreaterThan(0);
  }, 1_800_000);

  test.runIf(process.env.READ_STREAM === '1')('F2\'s quick flood without drying, recorded', async () => {
    const without = runFlood(await floodRunOf(F2_QUICK_FLOOD, { drying: null }));
    const dried = runFlood(await floodRunOf(F2_QUICK_FLOOD), { toDry: true });
    const atRest = (f: FloodFigures): Record<'ticks' | 'evaluations' | 'seconds' | 'bytesPerVoxel', number> => ({
      ticks: f.ticksToRest, evaluations: f.updatesTotal, seconds: f.seconds, bytesPerVoxel: f.diffBytesPerVoxel,
    });
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(join(OUT_DIR, 'F2.noDrying.recorded.json'), `${JSON.stringify({
      flood: F2_QUICK_FLOOD, limit: dried.tickLimit, noDrying: atRest(without), drying: atRest(dried),
      dry: { ticks: dried.ticksToDry, evaluations: dried.updatesTotalDry, seconds: dried.secondsDry, bytesPerVoxel: dried.diffBytesPerVoxelDry },
      runs: { noDrying: without, drying: dried },
    }, null, 2)}\n`);
    expect.soft(without.atRest, 'at rest without drying').toBe(true);
    expect.soft(dried.atRest, 'at rest with drying').toBe(true);
    expect(dried.diffBytesPerVoxelDry, `dry within ${dried.tickLimit} ticks`).not.toBeNaN();
  }, 1_800_000);
}
