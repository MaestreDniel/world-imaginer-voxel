/**
 * The drying basins (SP7e spec §7.2, its Task 20): `DRY_BASINS`, the spec's table of what is left of some buckets in a
 * walled basin or on open ground, and `runDry`, a scenario run with drying on until nothing moves and no timer is left,
 * or the spec's §7.3 limit passes. `F1.dryRest` (`test/metrics/lavaSim.metric.ts`) reads every basin, the small ones run
 * in `test/unit/simHarness.test.ts` too.
 */
import type { Edit } from '../../src/sim/edits';
import { dries } from '../../src/sim/fluidSim';
import { EVAPORATE_REST_TICKS, EVAPORATE_STEP_TICKS } from '../../src/sim/simLimits';
import { FLUID_FINITE, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { AIR, STONE } from '../../src/world/blocks/index';
import { applyScenarioEdit, bandOf, createScenarioSim, finiteEighths, SCENARIO_REST_MAX, type SimScenario } from './simScenarios';
import { createSimWorld } from './simWorld';

/** One basin: its fixture, the eighths its buckets hold, and what the spec says is left: nothing, or all of it. */
export interface DryBasin { readonly make: () => SimScenario; readonly startEighths: number; readonly left: 'none' | 'all' }

/** The most ticks one eighth waits after the last write (SP7e spec §7.3): 600, the spread's 15 and one step. */
const TICKS_PER_EIGHTH = 620;
const BUCKET_EIGHTHS = 8;
/** Every basin's box, as `simScenarios.ts`' plane: 4 columns round the origin. */
const BOX = { x0: -16, y0: -4, z0: -16, w: 32, h: 24, d: 32 } as const;

/** A full bucket (8/8 finite) poured by a click into the air at (x, 1, z). */
const bucket = (x: number, z: number): Edit => ({ x, y: 1, z, op: 'set', value: (AIR << 8) | WATER_SOURCE | FLUID_FINITE, expect: AIR << 8, looseFluid: true });

/** `n` buckets in one step on the first cells of the w × d floor from (0, 1, 0), x first, then z. */
function pour(n: number, w: number, d: number): Edit[] {
  if (n > w * d) throw new RangeError(`pour: ${n} buckets on ${w} x ${d} cells`);
  return Array.from({ length: n }, (_, i) => bucket(i % w, Math.floor(i / w)));
}

/** Rock with w × d cells open from (0, 1, 0) at y 1 … 4 (three layers of air over the floor layer), and its buckets. */
function walled(name: string, w: number, d: number, buckets: number, left: DryBasin['left']): DryBasin {
  const make = (): SimScenario => {
    const world = createSimWorld(BOX, () => STONE);
    for (let y = 1; y <= 4; y++) for (let z = 0; z < d; z++) for (let x = 0; x < w; x++) world.setBlock(x, y, z, AIR);
    world.generate();
    return { name, world, edits: [pour(buckets, w, d)], seeds: [], meta: { box: bandOf(world) } };
  };
  return { make, startEighths: BUCKET_EIGHTHS * buckets, left };
}

/** Flat stone (y ≤ 0) under air, and a full square of buckets of side `side` from (0, 1, 0). */
function open(name: string, side: number): DryBasin {
  const make = (): SimScenario => {
    const world = createSimWorld(BOX, (y) => (y <= 0 ? STONE : AIR));
    world.generate();
    return { name, world, edits: [pour(side * side, side, side)], seeds: [], meta: { box: bandOf(world) } };
  };
  return { make, startEighths: BUCKET_EIGHTHS * side * side, left: 'none' };
}

/**
 * The spec's table (§7.2), its open ground as three basins, and its holes of 1 and 2 cells. Whether a walled pool holds
 * depends on where its buckets go: these are for the first n cells (`pour`).
 */
export const DRY_BASINS: readonly DryBasin[] = [
  walled('row3', 3, 1, 1, 'none'),
  walled('pool3x3of3', 3, 3, 3, 'none'),
  walled('pool3x3of4', 3, 3, 4, 'none'),
  walled('pool3x3of5', 3, 3, 5, 'all'),
  walled('pool5x5of8', 5, 5, 8, 'none'),
  walled('pool5x5of12', 5, 5, 12, 'none'),
  walled('pool5x5of15', 5, 5, 15, 'all'),
  open('open1', 1),
  open('open4', 2),
  open('open16', 4),
  walled('hole1', 1, 1, 1, 'all'),
  walled('hole2', 2, 1, 1, 'all'),
];

/** `runDry`'s answer. */
export interface DryRun {
  /** Ticks until nothing was pending for the first time. */
  readonly restTicks: number;
  /** `simTick` at the end. */
  readonly ticks: number;
  /** `restTicks` + 620 a starting eighth (SP7e spec §7.3): drying has ended by then. */
  readonly limit: number;
  /** Whether nothing was pending and no timer left at the end: false when `limit` stopped it. */
  readonly done: boolean;
  /** The eighths left in the scenario's box. */
  readonly left: number;
  readonly evaporated: number;
  /** The voxels of the box that `dries` holds for at the end: water that could dry and did not. */
  readonly thin: number;
}

/** The voxels of `s.meta.box` that `dries` holds for. */
function thinVoxels({ world, meta: { box: [x0, y0, z0, x1, y1, z1] } }: SimScenario): number {
  let n = 0;
  for (let y = y0; y < y1; y++) for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) if (dries(world.value(x, y, z), world.generated(x, y, z))) n++;
  return n;
}

/**
 * Runs `s` on the tick engine with drying on, at the waits the game ships with: its edit steps, each once nothing is
 * pending, ticks to the first rest (`SCENARIO_REST_MAX` at most, else it throws), then ticks while one is pending or a
 * timer runs, the clock skipped over the empty ones (`skipTo`) as the game's loop does, never past the limit.
 */
export function runDry(s: SimScenario, startEighths: number): DryRun {
  const sim = createScenarioSim(s, undefined, { drying: { restTicks: EVAPORATE_REST_TICKS, stepTicks: EVAPORATE_STEP_TICKS } });
  for (const step of s.edits) {
    for (const e of step) applyScenarioEdit(s.world, sim, e);
    while (sim.pendingCount() > 0 && sim.simTick < SCENARIO_REST_MAX) sim.tick();
    if (sim.pendingCount() > 0) throw new Error(`runDry: ${s.name} is not at rest by tick ${SCENARIO_REST_MAX}`);
  }
  const restTicks = sim.simTick;
  const limit = restTicks + TICKS_PER_EIGHTH * startEighths;
  while ((sim.pendingCount() > 0 || sim.nextTimer() !== -1) && sim.simTick < limit) {
    if (sim.pendingCount() === 0) sim.skipTo(Math.min(sim.nextTimer() - 1, limit));
    if (sim.simTick < limit) sim.tick();
  }
  const done = sim.pendingCount() === 0 && sim.nextTimer() === -1;
  return { restTicks, ticks: sim.simTick, limit, done, left: finiteEighths(s.world, s.meta.box), evaporated: sim.evaporated, thin: thinVoxels(s) };
}
