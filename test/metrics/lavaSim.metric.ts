/**
 * SP7e's F1 and F3 cases; quick and full only (fast registers a skipped test), in CI's `caves-presets-params`.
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
 * - **F1 with lava** (`.out/F1.lava.json`; SP7e spec §15, Task 44), over `LAVA_FIXTURES` (`lavaScenarios.ts`), each run to
 *   rest on an array world, and over a real place: `lavaTickLogDiffs` the entries that differ between two runs of each;
 *   `lavaVolumeDrift` Σ |before + edits − after − left| of small water and of small lava; `lavaReturnMismatch` what a break
 *   and its plug, a cut and a wall opened and closed leave changed, bit 6 aside; `lavaRestTicks` the most ticks to rest;
 *   `lavaRestState` the endless lava stopped short or with no source at the real place (`auditRest`), less what the
 *   generator left so; `contactsLeft` the lava at rest that could still react with water, at the real place in the groups
 *   the run touched. Each run is in `.out/F1.lavaRuns.json`.
 * - **F3 with lava** (`.out/F3.lava.json`): 2,000 ticks with no edit over the generated lava, over a dry paste and over an
 *   older save's thin water and lava; and the voxels pending outside what two lava fronts woke (as `fluidSim.metric.ts`'
 *   `ticksOutsideFront`, for both fluids). Each reading is in `.out/F3.lavaRuns.json`.
 * - **Lava's wait beside a flood** (Task 47; SP7e spec §9.7), only recorded (`.out/F1.lavaWait.json`): the ticks from the
 *   first of the step a voxel of lava first asked for to its evaluation in one of lava's steps, while a paste's water
 *   fills every place (`floodBesideLava`). It decides whether places of lava's steps are kept for lava.
 * - **The real place** (`realPlace`): one engine on `DT1_LAVA_REGION`, idle first, then
 *   the box round the first contact rock (`naturalContactRock`) cut, undone, pasted in the air, undone and redone, and that
 *   rock broken, so that the lava and the water behind it meet. No generated lava touches water there (`population`). The
 *   rock may have no endless lava in reach, so an endless pool's bank is broken too, for `lavaRestState`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { MIN_Y, REVEAL_TICKS_WATER, SIM_MAX_UPDATES } from '../../src/core/constants';
import { colKey, colKeyCx, colKeyCz, inSimDisc } from '../../src/core/coords';
import { TICK_INDEX_MASK, tickAge } from '../../src/persist/diffCodec';
import { NO_ENTRY } from '../../src/sim/diffStore';
import { createDrainMaps } from '../../src/sim/drainMap';
import { applyEdits, createEditScratch, generatedAt, type Edit, type EditHooks } from '../../src/sim/edits';
import { createFluidSim, isLavaTick, voxelClass, type FluidSim } from '../../src/sim/fluidSim';
import { CLASS_FINITE, CLASS_PERMANENT } from '../../src/sim/permanence';
import { GATHER_RADIUS } from '../../src/sim/simLimits';
import { cutBatch, pasteBatch, type Box } from '../../src/ui/world/pasteBatch';
import {
  FLUID_FINITE, FLUID_LAVA, FLUID_WATER, fluidType, hasFluid, LAVA_SOURCE, packFluid, volumeOf, WATER_SOURCE,
} from '../../src/world/blocks/fluid';
import { isPassable } from '../../src/world/blocks/fluidRules';
import { AIR, COBBLESTONE, OBSIDIAN, STONE } from '../../src/world/blocks/index';
import type { ColumnDiff } from '../../src/world/store/api';
import { DRY_BASINS, runDry, type DryBasin, type DryRun } from '../harness/dryScenarios';
import {
  contactRockAt, contactsLeft, floodBesideLava, generatedOf, LAVA_FIXTURES, LAVA_WINDOW, lavaBreakAndPlug, lavaCutOpen, lavaCutWalled,
  naturalBank, naturalContactRock, runLava, smallPoolOpened, touchesWater, voxels,
} from '../harness/lavaScenarios';
import { currentTier, metricTest } from '../harness/metric';
import { auditRest, type RestAudit } from '../harness/restState';
import {
  applyScenarioEdit, assertDecoratedReads, DT1_LAVA_REGION, engineWorld, F2_QUICK_FLOOD, finiteEighths, floodRunOf,
  fluidComponent, frontRun, isWater, lakeRimWide, logDiffs, runFlood, SCENARIO_REST_MAX, shellOf, storeSimRunOf, voxelKey, voxelOfKey,
  type FloodFigures, type FrontRun, type ScenarioRun, type SimScenario, type StoreSimRun,
} from '../harness/simScenarios';
import { placeOf } from '../harness/undoRun';

const OUT_DIR = fileURLToPath(new URL('./.out/', import.meta.url));
/** The eighths of `lakeRimWide`'s lake, 60 × 12 × 3 full voxels. */
const LAKE_RIM_WIDE_EIGHTHS = 17_280;

type Pos = readonly [x: number, y: number, z: number];

/** The voxel of entry i of `d`, the diff of the column `key`. */
const entryPos = (key: number, d: ColumnDiff, i: number): Pos =>
  [16 * colKeyCx(key) + (d.idx[i]! & 15), MIN_Y + 16 * d.sy[i]! + (d.idx[i]! >> 8), 16 * colKeyCz(key) + ((d.idx[i]! >> 4) & 15)];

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
  // The raw generated value, not the sim's (`underIce`): no water freezes in this region.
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
        const at = entryPos(key, d, i);
        voxels.set(at.join(','), at);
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
      const d = diffs.columnDiff(colKeyCx(key), colKeyCz(key))!;
      const g = store.generated(colKeyCx(key), colKeyCz(key))!;
      for (let i = 0; i < d.value.length; i++) {
        const at = entryPos(key, d, i);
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

// ---------------------------------------------------------------- F1 and F3 with lava (Task 44; SP7e spec §15)

/** Bit 6 of a fluid byte: the mark a fluid may leave where it gives a voxel back its generated byte. */
const BIT_6 = 64;
/** An idle run's ticks (F3's, SP7c spec §12.1). */
const IDLE_TICKS = 2_000;

/** One fixture's run to rest, its small eighths before and after (water, lava) over its box, and how it was at rest. */
interface LavaRun {
  readonly s: SimScenario;
  readonly before: readonly [water: number, lava: number];
  readonly after: readonly [water: number, lava: number];
  readonly r: ScenarioRun;
}

function lavaRun(s: SimScenario): LavaRun {
  const eighths = (): readonly [number, number] => [finiteEighths(s.world, s.meta.box), finiteEighths(s.world, s.meta.box, FLUID_LAVA)];
  const before = eighths();
  const r = runLava(s, SCENARIO_REST_MAX);
  return { s, before, after: eighths(), r };
}

/** |before + edits − after − left| of small water plus the same of small lava. */
function drift({ before, after, r }: LavaRun): number {
  const water = before[0] + r.editEighths - after[0] - (r.absorbed + r.evaporated + r.waterPetrified);
  const lava = before[1] + r.lavaEditEighths - after[1] - (r.absorbedLava + r.lavaHardened);
  return Math.abs(water) + Math.abs(lava);
}

/** The voxels of `s`'s box whose value is not `was`'s, plus those whose entry is not the one `was`'s value has; bit 6 aside. */
function notReturned(s: SimScenario, was: (x: number, y: number, z: number) => number): number {
  const { world } = s;
  let n = 0;
  for (const [x, y, z] of voxels(s.meta.box)) {
    const before = was(x, y, z);
    const g = world.generated(x, y, z);
    const e = world.entry(x, y, z);
    if (((world.value(x, y, z) ^ before) & ~BIT_6) !== 0) n++;
    if (((((e === NO_ENTRY ? g : e) ^ before)) & ~BIT_6) !== 0) n++;
  }
  return n;
}

/** F1's figures over the fixtures. */
function fixtureFigures() {
  const runs = new Map(LAVA_FIXTURES.map((make) => [make, lavaRun(make())] as const));
  const all = [...runs.values()];
  const generated = (make: () => SimScenario): number => {
    const { s } = runs.get(make)!;
    return notReturned(s, (x, y, z) => s.world.generated(x, y, z));
  };
  // The walled box's state to return to: glass and a dry room, as the cut alone leaves them.
  const whole = lavaCutWalled();
  const cutOnly = lavaRun({ ...whole, edits: whole.edits.slice(0, 1) }).s.world;
  const lavaReturnMismatch = generated(lavaBreakAndPlug) + generated(lavaCutOpen)
    + notReturned(runs.get(lavaCutWalled)!.s, (x, y, z) => cutOnly.value(x, y, z));
  return {
    lavaTickLogDiffs: LAVA_FIXTURES.reduce((n, make) => n + logDiffs(runs.get(make)!.r.log, runLava(make(), SCENARIO_REST_MAX).log), 0),
    lavaVolumeDrift: all.reduce((n, run) => n + drift(run), 0),
    lavaReturnMismatch,
    lavaRestTicks: Math.max(...all.map(({ r }) => (r.atRest ? r.ticks : SCENARIO_REST_MAX + 1))),
    contactsLeft: all.reduce((n, { s }) => n + contactsLeft(s.world, s.meta.box), 0),
    runs: all.map(({ s, before, after, r }) => ({
      name: s.name, ticks: r.ticks, atRest: r.atRest, writes: r.log.length, before, after, edits: [r.editEighths, r.lavaEditEighths],
      water: { absorbed: r.absorbed, evaporated: r.evaporated, petrified: r.waterPetrified },
      lava: { absorbed: r.absorbedLava, hardened: r.lavaHardened }, missing: r.missing,
    })),
  };
}

/** Lava's wait beside a flood is read over this many ticks, 60 of lava's steps. */
const WAIT_TICKS = 1_800;
/** A water step's ticks, and the evaluations it has room for at the cap. */
const STEP_TICKS = REVEAL_TICKS_WATER;
const STEP_PLACES = STEP_TICKS * SIM_MAX_UPDATES;

/**
 * The waits, in ticks, of `floodBesideLava`'s lava: for each evaluation of a voxel that holds lava in one of lava's
 * steps, from the first tick of the step it first asked for (`tickAge`, read as the step opens) to its own. With them the
 * share of the steps that used every place.
 */
function lavaWaits(): { readonly waits: number[]; readonly floodAtCap: number } {
  const { world, seeds, edits, meta: { box: [x0, y0, z0, x1, y1, z1] } } = floodBesideLava();
  const waits: number[] = [];
  /** Per voxel of the channel with an entry, the steps it has waited as the step opened. */
  const waited = new Map<number, number>();
  let used = 0;
  const sim = createFluidSim({
    world: engineWorld(world), classOf: world.classOf, lacked: () => NaN, decorated: () => true, drain: createDrainMaps(),
    openWater: (x, y, z) => world.openWater(x, y, z), strict: true, drying: null,
    onEvaluate: (tick, x, y, z) => {
      used++;
      if (!isLavaTick(tick) || fluidType(world.value(x, y, z) & 0xFF) !== FLUID_LAVA) return;
      const steps = waited.get(voxelKey(x, y, z));
      if (steps === undefined) throw new Error(`lava's wait: (${x}, ${y}, ${z}) runs at tick ${tick} with no entry as its step opened`);
      waits.push(STEP_TICKS * steps + (tick % STEP_TICKS));
    },
  });
  for (const p of seeds) for (const q of [p, ...around(p)]) sim.schedule(...q);
  for (const e of edits[0]!) applyScenarioEdit(world, sim, e);
  let steps = 0;
  let full = 0;
  while (sim.simTick < WAIT_TICKS - 1) {
    if ((sim.simTick + 1) % STEP_TICKS === 0) {
      waited.clear();
      for (let cz = z0 >> 4; cz <= (z1 - 1) >> 4; cz++) for (let cx = x0 >> 4; cx <= (x1 - 1) >> 4; cx++) {
        for (const { packedPos } of sim.ticksOf(cx, cz)) {
          const i = packedPos & TICK_INDEX_MASK;
          const [x, y, z] = [16 * cx + (i & 15), (i >> 8) + MIN_Y, 16 * cz + ((i >> 4) & 15)];
          if (y >= y0 && y < y1) waited.set(voxelKey(x, y, z), tickAge(packedPos));
        }
      }
      used = 0;
    }
    sim.tick();
    if ((sim.simTick + 1) % STEP_TICKS !== 0 || sim.simTick < STEP_TICKS) continue;
    steps++;
    if (used === STEP_PLACES) full++;
  }
  return { waits: waits.sort((a, b) => a - b), floodAtCap: full / steps };
}

/** Voxel (x, y, z) of `run`'s store now, −1 where its column is not Published. */
const valueOf = (run: StoreSimRun) => (x: number, y: number, z: number): number => {
  const b = run.view.store.blockAt(x, y, z);
  return b < 0 ? -1 : (b << 8) | run.view.store.fluidAt(x, y, z);
};

/** Every entry of `run`, by voxel. */
function entriesOf(run: StoreSimRun): Map<number, number> {
  const out = new Map<number, number>();
  for (const key of run.diffs.columns()) {
    const d = run.diffs.columnDiff(colKeyCx(key), colKeyCz(key))!;
    for (let i = 0; i < d.value.length; i++) out.set(voxelKey(...entryPos(key, d, i)), d.value[i]!);
  }
  return out;
}

/** An idle run of `IDLE_TICKS`: the ticks that evaluated something, and the entries that came, went or changed. */
interface Idle { readonly ticks: number; readonly entries: number }

function idle(run: StoreSimRun): Idle {
  const before = entriesOf(run);
  let ticks = 0;
  for (let t = 0; t < IDLE_TICKS; t++) if (run.tick().updates > 0) ticks++;
  const after = entriesOf(run);
  let entries = 0;
  for (const [k, v] of after) if (before.get(k) !== v) entries++;
  for (const k of before.keys()) if (!after.has(k)) entries++;
  return { ticks, entries };
}

type Changed = ReadonlyArray<{ readonly at: Pos; readonly before: number; readonly after: number }>;

/** A tool's step as the page keeps it: the voxels whose entry `edits` changed, with it before and after. */
function toolStep(run: StoreSimRun, edits: readonly Edit[]): Changed {
  const entry = ({ x, y, z }: Edit): number =>
    run.diffs.get(x >> 4, z >> 4, (y - MIN_Y) >> 4, (((y - MIN_Y) & 15) << 8) | ((z & 15) << 4) | (x & 15));
  const before = edits.map(entry);
  run.edit(edits);
  return edits.map((e, k) => ({ at: [e.x, e.y, e.z] as const, before: before[k]!, after: entry(e) })).filter((c) => c.before !== c.after);
}

/** The page's undo (`redo`: its redo) of `step`, as `blockHistory.ts` posts it; a refusal throws. */
function takeBack(run: StoreSimRun, step: Changed, redo = false): void {
  run.edit((redo ? step : [...step].reverse()).map(({ at: [x, y, z], before, after }): Edit => {
    const [from, to] = redo ? [before, after] : [after, before];
    return {
      x, y, z, ...(to === NO_ENTRY ? { op: 'revert', value: 0 } : { op: 'set', value: to }), expect: from === NO_ENTRY ? 0 : from,
      tool: true, ...(from === NO_ENTRY ? { generatedExpect: true } : {}),
    };
  }));
}

const around = ([x, y, z]: Pos): readonly Pos[] => [[x - 1, y, z], [x + 1, y, z], [x, y, z - 1], [x, y, z + 1], [x, y + 1, z], [x, y - 1, z]];

/**
 * The lava that could still react in the fluid connected to the voxels `edited` or changed, or beside them
 * (`fluidComponent`), at rest. The sea joins groups of contacts that nothing came near, and those stay as generated (SP7e
 * spec §10.3), so a contact is `left` unless its generated group, the contacts joined face to face with it, holds no voxel
 * that the run changed or edited, nor touches one; those are counted in `untouched`. `group` is the size of `first`'s
 * generated group, recorded only: since SP8b1 D leaves no contact, so it should read 1, `first` alone.
 */
function groupsLeft(run: StoreSimRun, edited: ReadonlySet<number>, first: Pos): { left: Pos[]; untouched: number; group: number } {
  const value = valueOf(run);
  const generated = generatedOf(run);
  const reacts = (read: typeof value, [x, y, z]: Pos): boolean => contactsLeft({ value: read }, [x, y, z, x + 1, y + 1, z + 1]) > 0;
  const { cx0, cz0, w, h } = run.view;
  const inside = (x: number, z: number): boolean => x >= 16 * cx0 && x < 16 * (cx0 + w) && z >= 16 * cz0 && z < 16 * (cz0 + h);
  const asGenerated = (x: number, y: number, z: number): number => (inside(x, z) ? generated(x, y, z) : -1);
  const near = shellOf(new Set([...edited, ...entriesOf(run).keys()]));
  const connected = new Set<number>();
  for (const k of near) if (!connected.has(k)) for (const c of fluidComponent({ value }, ...voxelOfKey(k))) connected.add(c);
  /** Per generated contact, whether its group was touched. */
  const groups = new Map<number, boolean>();
  const groupOf = (from: Pos): number[] => {
    const seen = new Set([voxelKey(...from)]);
    for (const k of seen) for (const p of around(voxelOfKey(k))) if (reacts(asGenerated, p)) seen.add(voxelKey(...p));
    return [...seen];
  };
  const left: Pos[] = [];
  let untouched = 0;
  for (const k of connected) {
    const p = voxelOfKey(k);
    if (!reacts(value, p)) continue;
    if (reacts(asGenerated, p) && !groups.has(k)) {
      const group = groupOf(p);
      const touched = group.some((c) => near.has(c));
      for (const c of group) groups.set(c, touched);
    }
    if (groups.get(k) === false) untouched++;
    else left.push(p);
  }
  return { left, untouched, group: groupOf(first).length };
}

/** The box's side of 5 blocks round the contact, and how far over it its copy is pasted at least. */
const CONTACT_SIDE = 5;
const PASTE_RISE = 24;
/** The dry paste, and the older save's thin films. */
const DRY_PASTE = { w: 16, h: 8, d: 16 } as const;
const OLD_FILMS = 32;
/** The simulation distance at the region's centre column. */
const SIM_DISC = 4;

/** The contact rock, the box round it cut, undone, pasted, undone and redone, then the rock and the bank broken (`realPlace`). */
function contactRun(run: StoreSimRun) {
  const value = valueOf(run);
  const restTicks: Record<string, number> = {};
  const rest = (name: string): void => {
    let t = 0;
    for (; run.sim.pendingCount() > 0; t++) {
      if (t === SCENARIO_REST_MAX) throw new Error(`the real place, ${name}: ${run.sim.pendingCount()} still pending after ${t} ticks`);
      run.tick();
    }
    run.sim.closeStep();
    if (run.sim.parkedCount() > 0) throw new Error(`the real place, ${name}: ${run.sim.parkedCount()} ticks parked`);
    restTicks[name] = t;
  };
  const contact = naturalContactRock(run);
  const [x, y, z] = contact;
  const box: Box = { x0: x - 2, y0: y - 2, z0: z - 2, w: CONTACT_SIDE, h: CONTACT_SIDE, d: CONTACT_SIDE };
  const cellsOf = (b: Box): Pos[] => [...voxels([b.x0, b.y0, b.z0, b.x0 + b.w, b.y0 + b.h, b.z0 + b.d])];
  const read = (b: Box): Uint32Array => Uint32Array.from(cellsOf(b), (p) => value(...p));
  const batch = (edits: ReturnType<typeof cutBatch>): readonly Edit[] => {
    if (!('length' in edits)) throw new Error(`the real place: refused, '${edits.why}'`);
    return edits;
  };
  const bank = naturalBank(run);
  /** The lava of the 3 × 3 columns round the contact and round the bank against its reference. */
  const audits = (): RestAudit[] => [contact, bank].map(([ax, , az]) => auditRest(
    run, { x0: 16 * ((ax >> 4) - 1), z0: 16 * ((az >> 4) - 1), x1: 16 * ((ax >> 4) + 2), z1: 16 * ((az >> 4) + 2) }, FLUID_LAVA,
  ));
  const auditsBefore = audits();

  // The copy is taken with the cut, while the rock still parts its lava and water.
  const copy = read(box);
  const generated = generatedOf(run);
  const cut = toolStep(run, batch(cutBatch(box, copy, Uint32Array.from(cellsOf(box), (p) => generated(...p)))));
  const cutCells = cut.length;
  rest('cut');
  takeBack(run, cut);
  expect(read(box), 'the cut undone: the box as before it').toEqual(copy);
  rest('cut undone');

  const dry = (b: Box): boolean => cellsOf({ x0: b.x0 - 1, y0: b.y0 - 1, z0: b.z0 - 1, w: b.w + 2, h: b.h + 2, d: b.d + 2 }).every((p) => value(...p) === AIR << 8);
  let at: Box = { ...box, y0: box.y0 + PASTE_RISE };
  while (!dry(at)) at = { ...at, y0: at.y0 + 1 };
  const paste = toolStep(run, batch(pasteBatch({ w: box.w, h: box.h, d: box.d, values: copy }, 0, at, read(at))));
  rest('paste');
  takeBack(run, paste);
  takeBack(run, paste, true);
  rest('paste undone and redone');

  const breakBlock = ([bx, by, bz]: Pos): void => {
    run.edit([{ x: bx, y: by, z: bz, op: 'set', value: AIR << 8, expect: value(bx, by, bz), looseFluid: true }]);
  };
  breakBlock(contact);
  // Air or fluid round the rock just after the break, and rock once both fluids have come to rest: they reacted there.
  const open = [...voxels([x - 1, y - 1, z - 1, x + 2, y + 2, z + 2])].filter((p) => isPassable(value(...p) >> 8));
  rest('break');
  const hardened = open.filter((p) => [OBSIDIAN, COBBLESTONE, STONE].includes(value(...p) >> 8)).length;
  breakBlock(bank);
  rest('bank');
  const auditsAfter = audits();

  const edited = new Set([...cellsOf(box), ...cellsOf(at), contact, bank].map((p) => voxelKey(...p)));
  const lava = around(contact).find((p) => fluidType(generated(...p) & 0xFF) === FLUID_LAVA)!;
  const { left, untouched, group } = groupsLeft(run, edited, lava);
  // The generator's own faults, at each place, are not the run's.
  const faulty = (audit: RestAudit): number => audit.stoppedShort + audit.sourceless;
  return {
    contact, bank, copied: { lava: copy.filter((v) => fluidType(v & 0xFF) === FLUID_LAVA).length, water: copy.filter((v) => fluidType(v & 0xFF) === FLUID_WATER).length },
    cut: cut.length, pasteAt: [at.x0, at.y0, at.z0], pasted: paste.length, hardened, restTicks, auditsBefore, auditsAfter,
    group, contactsLeft: left.length, contactsAt: left.slice(0, 12), contactsUntouched: untouched,
    lavaRestState: auditsAfter.reduce((n, audit, i) => n + Math.max(0, faulty(audit) - faulty(auditsBefore[i]!)), 0),
  };
}

/** What F1 and F3 read on `DT1_LAVA_REGION`, in the order the module comment says. */
async function readRealPlace() {
  const seconds: Record<string, number> = {};
  let mark = performance.now();
  const lap = (name: string): void => {
    const t = performance.now();
    seconds[name] = Math.round((t - mark) / 10) / 100;
    mark = t;
  };
  const tier = currentTier();
  const workerDir = `lavaSimWorker-${tier}`;
  const run = await storeSimRunOf({ ...DT1_LAVA_REGION, workerDir, disc: SIM_DISC });
  lap('region');
  const generated = generatedOf(run);
  const population = { standing: 0, touching: 0, rock: 0 };
  const { cx0, cz0, cx1, cz1 } = LAVA_WINDOW;
  for (let cz = cz0; cz < cz1; cz++) for (let cx = cx0; cx < cx1; cx++) {
    const col = run.view.store.generated(cx, cz)!;
    for (let sy = 0; sy < 24; sy++) {
      const cells = [...voxels([16 * cx, MIN_Y + 16 * sy, 16 * cz, 16 * cx + 16, MIN_Y + 16 * sy + 16, 16 * cz + 16])];
      if (typeof col.sectionBlocks(sy) !== 'number') population.rock += cells.filter((p) => contactRockAt(run, ...p)).length;
      const f = col.sectionFluid(sy);
      if (typeof f === 'number' && fluidType(f) !== FLUID_LAVA) continue;
      for (const p of cells) {
        const b = generated(...p) & 0xFF;
        if (fluidType(b) !== FLUID_LAVA) continue;
        if ((b & 0x3F) === LAVA_SOURCE) population.standing++;
        if (touchesWater(generated, ...p)) population.touching++;
      }
    }
  }
  const untouched = idle(run);
  lap('idle');

  // Stone on dry ground, no fluid within 8 blocks: it wakes nothing, and nothing moves after it. Then taken back.
  const at = placeOf(run, DRY_PASTE.w, DRY_PASTE.h, DRY_PASTE.d, false);
  const cells = [...voxels([...at, at[0] + DRY_PASTE.w, at[1] + DRY_PASTE.h, at[2] + DRY_PASTE.d])];
  const step = toolStep(run, cells.map(([x, y, z]) => ({ x, y, z, op: 'set', value: STONE << 8, expect: valueOf(run)(x, y, z), still: true, tool: true })));
  // The place's columns lie in the disc, so nothing there waits unread; its neighbours may not, so what parks counts too.
  const { cx0: rx, cz0: rz, w: rw, h: rh } = run.view;
  for (const [x, , z] of [cells[0]!, cells.at(-1)!]) {
    if (!inSimDisc((x >> 4) - rx - (rw >> 1), (z >> 4) - rz - (rh >> 1), SIM_DISC)) throw new Error(`the dry paste at ${at.join(', ')} leaves the disc`);
  }
  const dryPaste = { at, cells: step.length, scheduled: run.sim.pendingCount() + run.sim.timerCount() + run.sim.parkedCount(), ...idle(run) };
  takeBack(run, step);
  lap('dryPaste');

  // An older save's entries, on the same dry ground: thin water, and a source of lava, each on its own.
  const old = new Map<number, Array<{ sy: number; idx: number; value: number }>>();
  const film = (AIR << 8) | packFluid(FLUID_WATER, 6, false, false, true);
  for (const [i, x, z] of Array.from({ length: OLD_FILMS + 1 }, (_, k) => [k, at[0] + 2 * (k % 8), at[2] + 3 * (k >> 3)] as const)) {
    const y = run.view.store.heightAt('worldSurface', x, z)!;
    const key = colKey(x >> 4, z >> 4);
    if (!old.has(key)) old.set(key, []);
    old.get(key)!.push({ sy: (y - MIN_Y) >> 4, idx: (((y - MIN_Y) & 15) << 8) | ((z & 15) << 4) | (x & 15), value: i < OLD_FILMS ? film : (AIR << 8) | LAVA_SOURCE | FLUID_FINITE });
  }
  const real = contactRun(run);
  assertDecoratedReads(run, 'the real place');
  lap('contact');
  const diff = new Map([...old].map(([key, es]): [number, ColumnDiff] => {
    es.sort((a, b) => a.sy - b.sy || a.idx - b.idx);
    return [key, { sy: Uint8Array.from(es, (e) => e.sy), idx: Uint16Array.from(es, (e) => e.idx), value: Uint32Array.from(es, (e) => e.value) }];
  }));
  const saved = await storeSimRunOf({ ...DT1_LAVA_REGION, workerDir, disc: SIM_DISC, threads: 1, cache: false, diff });
  lap('older save, region');
  const olderSave = { loaded: saved.diffs.size, ...idle(saved) };
  lap('older save, idle');
  return { population, untouched, dryPaste, olderSave, real, seconds };
}

let realMemo: ReturnType<typeof readRealPlace> | null = null;
/** `readRealPlace`, once a file: F1 and F3 read it both. */
const realPlace = (): ReturnType<typeof readRealPlace> => realMemo ??= readRealPlace();

/** `frontRun` for both fluids over a fresh `make()`, with the scenario's name. */
function lavaFront(make: () => SimScenario, front: Pos, extra?: (sim: FluidSim) => void): FrontRun & { readonly name: string } {
  const s = make();
  return { name: s.name, ...frontRun(s, front, extra, [FLUID_WATER, FLUID_LAVA]) };
}

/** The bank of the endless pool broken and plugged, and a small pool's bank broken; each front the lava beside the break. */
const LAVA_FRONTS = [[lavaBreakAndPlug, [-1, 3, 0]], [smallPoolOpened, [-2, 4, 0]]] as const;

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

  metricTest('F1', ['lavaTickLogDiffs', 'lavaVolumeDrift', 'lavaReturnMismatch', 'lavaRestTicks', 'lavaRestState', 'contactsLeft'], async () => {
    const { runs, ...figures } = fixtureFigures();
    const { real, seconds } = await realPlace();
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(join(OUT_DIR, 'F1.lavaRuns.json'), `${JSON.stringify({ id: 'F1', tier, runs, real, seconds }, null, 2)}\n`);
    for (const r of runs) {
      expect.soft(r.atRest, `${r.name}: at rest`).toBe(true);
      // `lavaCutOpen` alone moves nothing: the lava is back in the same edit.
      expect.soft(r.writes > 0, `${r.name}: something moved`).toBe(r.name !== 'lavaCutOpen');
      expect.soft(r.missing, `${r.name}: evaluations that met a voxel without a class`).toBe(0);
    }
    expect.soft(real.copied.lava, 'the copy holds lava').toBeGreaterThan(0);
    expect.soft(real.copied.water, 'the copy holds water').toBeGreaterThan(0);
    expect.soft(real.hardened, 'the voxels round the broken rock that turned to rock').toBeGreaterThanOrEqual(1);
    expect.soft(real.auditsAfter[1]!.refVoxels, 'the endless lava the bank lets out').toBeGreaterThan(real.auditsBefore[1]!.refVoxels);
    return { ...figures, lavaRestState: real.lavaRestState, contactsLeft: figures.contactsLeft + real.contactsLeft };
  }, 600_000, { outName: 'F1.lava' });

  test('lavaTicksOutsideFront counts an extra tick two voxels inside the rock', () => {
    for (const [make, [x, y, z]] of LAVA_FRONTS) {
      const far = [x, y - 3, z] as const;
      const r = lavaFront(make, [x, y, z], (sim) => sim.schedule(...far, 5));
      expect(r.outside, r.name).toEqual([far]);
    }
  });

  test('F1 recorded: lava\'s wait beside a flood that holds the cap', () => {
    const { waits, floodAtCap } = lavaWaits();
    /** The least wait that a share p of them does not pass. */
    const at = (p: number): number => waits[Math.ceil(p * waits.length) - 1]!;
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(join(OUT_DIR, 'F1.lavaWait.json'), `${JSON.stringify({
      evaluated: waits.length, p50: at(0.5), p95: at(0.95), max: at(1), floodAtCap,
    }, null, 2)}\n`);
    expect(floodAtCap, 'steps that used every place').toBeGreaterThanOrEqual(0.9);
    expect(waits.length, 'lava evaluations read').toBeGreaterThanOrEqual(200);
  }, 120_000);

  metricTest('F3', ['lavaIdleTicks', 'lavaIdleDiffEntries', 'lavaTicksOutsideFront'], async () => {
    const { population, untouched, dryPaste, olderSave } = await realPlace();
    const fronts = LAVA_FRONTS.map(([make, front]) => lavaFront(make, front));
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(join(OUT_DIR, 'F3.lavaRuns.json'), `${JSON.stringify({ id: 'F3', tier, population, untouched, dryPaste, olderSave, fronts }, null, 2)}\n`);
    expect.soft(population.touching, 'generated lava that touches water').toBe(0);
    expect.soft(population.rock, 'generated rock where water met lava').toBeGreaterThan(0);
    expect.soft(population.standing, 'standing lava').toBeGreaterThan(0);
    expect.soft(dryPaste.cells, 'the dry paste').toBe(DRY_PASTE.w * DRY_PASTE.h * DRY_PASTE.d);
    expect.soft(dryPaste.scheduled, 'what the dry paste wakes').toBe(0);
    expect.soft(olderSave.loaded, 'the older save\'s entries').toBe(OLD_FILMS + 1);
    for (const f of fronts) expect.soft(f.atRest, `${f.name}: at rest`).toBe(true);
    const idles = [untouched, dryPaste, olderSave];
    return {
      lavaIdleTicks: idles.reduce((n, i) => n + i.ticks, 0), lavaIdleDiffEntries: idles.reduce((n, i) => n + i.entries, 0),
      lavaTicksOutsideFront: fronts.reduce((n, f) => n + f.outside.length, 0),
    };
  }, 600_000, { outName: 'F3.lava' });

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
