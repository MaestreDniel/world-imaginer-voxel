/**
 * The runtime water at rest (SP7f spec §8.2, §8.4; Task 4): does touched water end where the rule puts it? Read on real
 * terrain by `restState` and on three small fixtures by `restFixture`; `test/metrics/fluidSim.metric.ts` records both.
 *
 * - `restState` runs the tick engine over a site (`storeSimRunOf`, 32 × 32 columns, nothing parked by a disc) through its
 *   phases: every permanent voxel of the interior and of one column more round it woken, each of the site's breaks, 250
 *   edits beside permanent flows, random but on the default site, which has a written list (`restStateEdits.ts`). The
 *   interior is the region less `REST_MARGIN` columns, so the classes of every voxel read there find their protos. Water
 *   has `REST_STATE_TICKS` ticks to rest, lava and the water beside it `SCENARIO_REST_MAX` (SP7e spec §15): lava steps
 *   every 30 ticks, water every 5.
 * - `auditRest` then compares the world with its **reference**: the settle (`sparseSettle`) of the
 *   permanent sources that still stand, over the blocks as they are. Codes are the settle's, the lower the fuller. Lava
 *   stops the reference; small water does not, unless it is a source of its own, which stands and gives nothing.
 * - The fixtures (`pumpScenario`, `stallScenario`, `mixedPoolScenario`) hold the three known faults of the runtime's water
 *   in a few voxels each (§7.2, §7.3). They are not among `REST_FIXTURES`, whose every member must come to rest.
 */
import { REVEAL_TICKS_WATER } from '../../src/core/constants';
import { colKeyCx, colKeyCz } from '../../src/core/coords';
import type { ProfileId } from '../../src/core/params/profiles';
import { TICK_INDEX_MASK } from '../../src/persist/diffCodec';
import type { Edit } from '../../src/sim/edits';
import { voxelClass } from '../../src/sim/fluidSim';
import { CLASS_FINITE, CLASS_PERMANENT } from '../../src/sim/permanence';
import { underIce } from '../../src/sim/underIce';
import { FLUID_FINITE, FLUID_LAVA, FLUID_WATER, fluidType, hasFluid, NO_FLUID, WATER_SOURCE } from '../../src/world/blocks/fluid';
import { isPassable, type FluidRuleReader } from '../../src/world/blocks/fluidRules';
import { AIR, STONE } from '../../src/world/blocks/index';
import type { ColumnView } from '../../src/world/store/api';
import { referenceSettleKey } from './refs';
import { codeOf, openSources, sparseSettle, wholeDecorate, type SourceColumn, type WholeSettle } from './seams';
import {
  applyScenarioEdit, assertDecoratedReads, bandOf, createScenarioSim, isTimer, isWater, SCENARIO_REST_MAX, storeSimRunOf,
  type SimScenario, type StoreSimRun,
} from './simScenarios';
import { DEFAULT_SITE_EDITS } from './restStateEdits';
import { createSimWorld, type SimWorld } from './simWorld';
import { regionVoxelOf, type WaterBox } from './water';

type Pos = readonly [x: number, y: number, z: number];
/** An edit of the edits phase: its voxel, and the ticks that run after it. */
export type RestEdit = readonly [x: number, y: number, z: number, ticks: number];

/** A region the rest state is read on, with the blocks broken there one after another. */
export interface RestSite {
  label: string;
  seed: string;
  profile: ProfileId;
  cx0: number;
  cz0: number;
  size: number;
  breaks: readonly (readonly [number, number, number])[];
  /** The edits phase's edits where they are a written list; without one they are drawn (`drawEdits`). */
  edits?: readonly RestEdit[];
}

/**
 * The sites (SP7f plan, Task 4), each a quick caves region of seed '42'. The breaks are rims and floors of permanent
 * bodies, the largest flows the runtime prototype predicted there; two never come to rest at version 10, amplified's
 * first and floating_islands' second.
 */
export const REST_SITES: readonly RestSite[] = [
  {
    label: 'default', seed: '42', profile: 'default', cx0: 16, cz0: -16, size: 32,
    breaks: [[617, -4, -31], [647, 10, -48], [399, -8, -131]], edits: DEFAULT_SITE_EDITS,
  },
  {
    label: 'amplified', seed: '42', profile: 'amplified', cx0: -56, cz0: -24, size: 32,
    breaks: [[-594, 72, -21], [-600, 54, -87], [-531, 40, -179], [-752, 82, -243], [-496, 73, -221]],
  },
  {
    label: 'floating_islands', seed: '42', profile: 'floating_islands', cx0: -32, cz0: -24, size: 32,
    breaks: [[-259, 53, -199], [-175, 49, -180], [-128, 84, -240], [-256, -21, -158], [-122, 80, -5]],
  },
  { label: 'biome region', seed: '42', profile: 'default', cx0: -112, cz0: 80, size: 32, breaks: [] },
];

/**
 * A phase's tick limit for the water with no lava beside it (`waterPending`); the prototype's slowest rest took 5,095
 * ticks, at (−752, 82, −243). SP7e keeps it, and gives lava and the water beside it `SCENARIO_REST_MAX`: since lava moves,
 * default's edits rest 8,704 ticks after the last one, their water by 3,435 (the user, 2026-12-26; SP7e spec §24.6).
 */
export const REST_STATE_TICKS = 8_000;

/** The rings of columns a site's interior leaves out. */
const REST_MARGIN = 6;
/**
 * The rings the wake leaves out, one fewer: the reference runs over the whole region, so a seam just outside the interior
 * must be filled too, or the water it would let in is missing at the interior's edge (the biome region's
 * (−1377, −50, 1514), fed past the edge across a seam). Nothing parks at 5 rings where the region is generated in the run
 * (`restState`); at 4 some voxels' classes do.
 */
const WAKE_MARGIN = 5;
/** The edits phase: how many, how far inside the interior their flow voxels lie, the ticks between (below). */
const EDITS = 250;
const EDITS_INSET = 24;
const EDITS_GAP = 40;
/** No edit below this layer: bedrock. */
const EDITS_Y_MIN = -58;
/** Bit 6 (`fluidUnsettled`). */
const BIT_6 = 64;

/** The interior at rest against its reference (the module comment), in voxels. */
export interface RestAudit {
  /** The voxels the reference holds wet, the sources that feed it among them. */
  refVoxels: number;
  /** The reference is wet, the world dry. */
  stoppedShort: number;
  /** As `stoppedShort`, but permanent water reaches the voxel only through small water that stands there fuller than it. */
  behindSmall: number;
  /** Both wet, the world at a higher code. */
  weaker: number;
  /** Permanent water the reference lacks, no standing source, whose byte is not the generated one. */
  sourceless: number;
  /** As `weaker`, under small water that stands fuller than the permanent water the reference has there; not in `weaker`. */
  underSmallWater: number;
}

/** One phase of `restState`. */
export interface RestPhase {
  phase: string;
  /** Nothing pending or parked at its end. */
  atRest: boolean;
  /** No water with no lava beside it pending from `REST_STATE_TICKS` ticks after its last edit on (`waterPending`). */
  waterAtRest: boolean;
  /**
   * The ticks from its last edit until nothing is pending, and until no such water is, looked at once a water step;
   * `SCENARIO_REST_MAX` at most.
   */
  restTicks: number;
  waterRestTicks: number;
  /** Its ticks, evaluations and committed writes. */
  ticks: number;
  updates: number;
  changed: number;
  /**
   * The wake phase's (0 in the others): the interior's permanent voxels, as generated or now, whose value changed though
   * their generated byte was already the whole region's (`wholeDecorate`: the settle, after the contacts), so no seam
   * explains it; bit 6 aside.
   */
  offSeam: number;
  audit: RestAudit;
}

// ---------------------------------------------------------------- the world as it stands

/** A column of `StandingWorld`. `sectionFluid` is the proto fluid that still stands, so `openSources` scans it as is. */
interface StandingColumn extends SourceColumn {
  readonly proto: ColumnView;
  readonly final: ColumnView;
  readonly generated: ColumnView;
}

/** The region as it stands, over the store's views: valid inside the read section it was built in. */
interface StandingWorld {
  column(cx: number, cz: number): StandingColumn;
  /** The value (`block << 8 | fluid`) now, and as generated (ice read as the water it froze, `underIce`); −1 outside. */
  value(x: number, y: number, z: number): number;
  generated(x: number, y: number, z: number): number;
  /** The voxel's class now (`voxelClass`). */
  classAt(x: number, y: number, z: number): number;
  /** The rules' reads, as the sim's own reader answers them (`simReader.ts`): the blocks now, the proto that stands. */
  readonly rules: FluidRuleReader;
}

/**
 * Section `sy` of the proto fluid `proto` where the fluid now, bit 7 aside, is still the generated one and the generated
 * block lets fluid through (`standingProto`: under contact rock no source stands). Generated ice counts as the water it
 * froze (`underIce`), so once broken the source stands.
 */
function standingSection(proto: ColumnView, generated: ColumnView, final: ColumnView, sy: number): Uint8Array | number {
  const p = proto.sectionFluid(sy);
  if (p === NO_FLUID) return NO_FLUID;
  const g = generated.sectionFluid(sy);
  const f = final.sectionFluid(sy);
  const b = generated.sectionBlocks(sy);
  const stands = (now: number, then: number): boolean => (now & ~FLUID_FINITE) === then;
  if (typeof p === 'number' && typeof g === 'number' && typeof f === 'number' && typeof b === 'number' && isPassable(b)) {
    return stands(f, g) ? p : NO_FLUID;
  }
  const out = new Uint8Array(4096);
  for (let i = 0; i < 4096; i++) {
    const source = typeof p === 'number' ? p : p[i]!;
    const then = underIce(((typeof b === 'number' ? b : b[i]!) << 8) | (typeof g === 'number' ? g : g[i]!), source);
    if (isPassable(then >> 8) && stands(typeof f === 'number' ? f : f[i]!, then & 0xFF)) out[i] = source;
  }
  return out;
}

function standingWorld(run: Pick<StoreSimRun, 'view' | 'perm'>): StandingWorld {
  const { view, perm } = run;
  const cols = new Map<number, StandingColumn>();
  const column = (cx: number, cz: number): StandingColumn => {
    const k = (cz - view.cz0) * view.w + (cx - view.cx0);
    let c = cols.get(k);
    if (c === undefined) {
      const proto = view.store.proto(cx, cz);
      const generated = view.store.generated(cx, cz);
      const final = view.store.final(cx, cz);
      if (proto === null || generated === null || final === null) throw new Error(`standingWorld: column (${cx}, ${cz}) is not Published`);
      const standing = new Array<Uint8Array | number | undefined>(24);
      c = {
        proto, final, generated,
        sectionBlocks: (sy) => final.sectionBlocks(sy),
        sectionFluid: (sy) => (standing[sy] ??= standingSection(proto, generated, final, sy)),
      };
      cols.set(k, c);
    }
    return c;
  };
  const inside = (x: number, y: number, z: number): boolean => y >= -64 && y < 320
    && x >= 16 * view.cx0 && x < 16 * (view.cx0 + view.w) && z >= 16 * view.cz0 && z < 16 * (view.cz0 + view.h);
  const read = (v: ColumnView, x: number, y: number, z: number): number => (v.block(x & 15, y, z & 15) << 8) | v.fluid(x & 15, y, z & 15);
  const value = (x: number, y: number, z: number): number => (inside(x, y, z) ? read(column(x >> 4, z >> 4).final, x, y, z) : -1);
  const generated = (x: number, y: number, z: number): number => {
    if (!inside(x, y, z)) return -1;
    const c = column(x >> 4, z >> 4);
    return underIce(read(c.generated, x, y, z), c.proto.fluid(x & 15, y, z & 15));
  };
  const passable = (x: number, y: number, z: number): boolean => {
    const v = value(x, y, z);
    return v >= 0 && isPassable(v >> 8);
  };
  return {
    column, value, generated,
    classAt: (x, y, z) => voxelClass(value(x, y, z), generated(x, y, z), perm.classOf, x, y, z),
    rules: {
      passable,
      protoFluid: (x, y, z) => {
        if (!passable(x, y, z)) return NO_FLUID;
        const s = column(x >> 4, z >> 4).sectionFluid((y + 64) >> 4);
        return typeof s === 'number' ? s : s[(((y + 64) & 15) << 8) | ((z & 15) << 4) | (x & 15)]!;
      },
      nibble: () => 0,
    },
  };
}

/** Runs `f` over the region as it stands, in a read section of its own. */
function reading<T>(run: Pick<StoreSimRun, 'view' | 'perm'>, f: (w: StandingWorld) => T): T {
  run.view.store.enterRead();
  try {
    return f(standingWorld(run));
  } finally {
    run.view.store.exitRead();
  }
}

/** Visits each voxel of fluid `type` of `box`, a box of whole columns, with its fluid byte, in the column set `of` picks. */
function eachFluid(
  w: StandingWorld, box: WaterBox, of: 'final' | 'generated', type: number, visit: (x: number, y: number, z: number, byte: number) => void,
): void {
  for (let cz = box.z0 >> 4; 16 * cz < box.z1; cz++) {
    for (let cx = box.x0 >> 4; 16 * cx < box.x1; cx++) {
      const col = w.column(cx, cz)[of];
      for (let sy = 0; sy < 24; sy++) {
        const f = col.sectionFluid(sy);
        if (typeof f === 'number' && fluidType(f) !== type) continue;
        for (let i = 0; i < 4096; i++) {
          const b = typeof f === 'number' ? f : f[i]!;
          if (fluidType(b) === type) visit(16 * cx + (i & 15), 16 * sy - 64 + (i >> 8), 16 * cz + ((i >> 4) & 15), b);
        }
      }
    }
  }
}

const inBox = (b: WaterBox, x: number, z: number): boolean => x >= b.x0 && x < b.x1 && z >= b.z0 && z < b.z1;

// ---------------------------------------------------------------- the wake and the audit

/**
 * Schedules every water voxel of `box` whose class is permanent and every dry passable voxel of it beside one (its 6
 * neighbours), each once; returns how many. Small water is not woken: lakes would drain (§8.4).
 */
export function wakePermanent(run: StoreSimRun, box: WaterBox): number {
  const wake = new Set<number>();
  reading(run, (w) => {
    eachFluid(w, box, 'final', FLUID_WATER, (x, y, z) => {
      if (w.classAt(x, y, z) !== CLASS_PERMANENT) return;
      wake.add(referenceSettleKey(run.view, x, y, z));
      for (const [nx, ny, nz] of [[x - 1, y, z], [x + 1, y, z], [x, y - 1, z], [x, y + 1, z], [x, y, z - 1], [x, y, z + 1]] as const) {
        if (!inBox(box, nx, nz)) continue;
        const v = w.value(nx, ny, nz);
        if (v >= 0 && isPassable(v >> 8) && !hasFluid(v & 0xFF)) wake.add(referenceSettleKey(run.view, nx, ny, nz));
      }
    });
  });
  for (const k of wake) run.sim.schedule(...regionVoxelOf(run.view, k));
  return wake.size;
}

/**
 * The audit of `interior` against its reference (the module comment; `RestAudit` says what each count holds). With `type`
 * lava it reads lava as the comment says of water, and water stops the reference (SP7e spec §15).
 */
export function auditRest(run: Pick<StoreSimRun, 'view' | 'perm'>, interior: WaterBox, type: number = FLUID_WATER): RestAudit {
  const { view } = run;
  const at = (k: number): [number, number, number] => regionVoxelOf(view, k);
  const keyOf = (x: number, y: number, z: number): number => referenceSettleKey(view, x, y, z);
  return reading(run, (w) => {
    const isSource = (x: number, y: number, z: number): boolean => fluidType(w.rules.protoFluid(x, y, z)) === type;
    const holds = (v: number): boolean => v >= 0 && fluidType(v & 0xFF) === type;
    const seeds = openSources(view, w.rules, (k) => {
      const [x, y, z] = at(k);
      return !isSource(x, y, z) || w.classAt(x, y, z) !== CLASS_PERMANENT;
    }, w.column)[type === FLUID_LAVA ? 'lava' : 'water'];
    const settle = (shut: ReadonlySet<number>): Map<number, number> => sparseSettle(type, w.rules, seeds, at, keyOf, {
      through: (k) => {
        if (shut.has(k)) return false;
        const b = w.value(...at(k)) & 0xFF;
        return !hasFluid(b) || fluidType(b) === type;
      },
    });
    /** Whether small fluid stands at the voxel, fuller than code `c`. */
    const fullerSmall = (x: number, y: number, z: number, c: number): boolean => {
      const v = w.value(x, y, z);
      return holds(v) && codeOf(v & 0xFF) < c && w.classAt(x, y, z) === CLASS_FINITE;
    };
    const ref = settle(new Set());
    // What permanent fluid reaches without passing fuller small fluid: those voxels shut, and settled again, until no
    // other is found (a detour can arrive thinner, at small fluid that is then the fuller one).
    const shut = new Set<number>();
    let open = ref;
    for (;;) {
      const before = shut.size;
      for (const [k, c] of open) if (fullerSmall(...at(k), c)) shut.add(k);
      if (shut.size === before) break;
      open = settle(shut);
    }
    const a: RestAudit = { refVoxels: 0, stoppedShort: 0, behindSmall: 0, weaker: 0, sourceless: 0, underSmallWater: 0 };
    for (const [k, c] of ref) {
      const [x, y, z] = at(k);
      if (!inBox(interior, x, z)) continue;
      a.refVoxels++;
      const v = w.value(x, y, z);
      if (!holds(v)) {
        if (open.has(k)) a.stoppedShort++;
        else a.behindSmall++;
      } else if (codeOf(v & 0xFF) > c) {
        const above = ref.get(keyOf(x, y + 1, z));
        if (above !== undefined && fullerSmall(x, y + 1, z, above)) a.underSmallWater++;
        else a.weaker++;
      }
    }
    eachFluid(w, interior, 'final', type, (x, y, z, b) => {
      if (ref.has(keyOf(x, y, z)) || isSource(x, y, z) || b === (w.generated(x, y, z) & 0xFF)) return;
      if (w.classAt(x, y, z) === CLASS_PERMANENT) a.sourceless++;
    });
    return a;
  });
}

/** `RestPhase.offSeam`, from the DiffStore's entries: every voxel of the interior whose value is not the generated one. */
export function offSeamOf(run: Pick<StoreSimRun, 'view' | 'diffs' | 'perm'>, interior: WaterBox, whole: WholeSettle): number {
  const { view, diffs, perm } = run;
  return reading(run, (w) => {
    let n = 0;
    for (const key of diffs.columns()) {
      const cx = colKeyCx(key);
      const cz = colKeyCz(key);
      if (!inBox(interior, 16 * cx, 16 * cz)) continue;
      const d = diffs.columnDiff(cx, cz)!;
      for (let i = 0; i < d.value.length; i++) {
        const idx = d.idx[i]!;
        const x = 16 * cx + (idx & 15);
        const y = 16 * d.sy[i]! - 64 + (idx >> 8);
        const z = 16 * cz + ((idx >> 4) & 15);
        const v = w.value(x, y, z);
        const g = w.generated(x, y, z);
        if (((v ^ g) & 0xFF & ~BIT_6) === 0) continue;
        const want = whole.bytes.get(referenceSettleKey(view, x, y, z)) ?? view.store.proto(cx, cz)!.fluid(x & 15, y, z & 15);
        if (((g ^ want) & 0xFF & ~BIT_6) !== 0) continue;
        if ((isWater(v) && w.classAt(x, y, z) === CLASS_PERMANENT) || (isWater(g) && perm.classOf(x, y, z) === CLASS_PERMANENT)) n++;
      }
    }
    return n;
  });
}

/** Whether a voxel with a tick, pending or parked, is water, or dry beside water, with no lava in itself or its 6 neighbours. */
function waterPending(run: StoreSimRun): boolean {
  return reading(run, (w) => {
    for (const key of run.sim.columnsWithTicks()) {
      const cx = colKeyCx(key);
      const cz = colKeyCz(key);
      for (const t of run.sim.ticksOf(cx, cz)) {
        if (isTimer(t)) continue;
        const idx = t.packedPos & TICK_INDEX_MASK;
        const x = 16 * cx + (idx & 15);
        const y = (idx >> 8) - 64;
        const z = 16 * cz + ((idx >> 4) & 15);
        let water = false;
        let lava = false;
        for (const [nx, ny, nz] of [[x, y, z], [x - 1, y, z], [x + 1, y, z], [x, y - 1, z], [x, y + 1, z], [x, y, z - 1], [x, y, z + 1]] as const) {
          const v = w.value(nx, ny, nz);
          if (v < 0) continue;
          const type = fluidType(v & 0xFF);
          if (type === FLUID_WATER) water = true;
          else if (type === FLUID_LAVA) lava = true;
        }
        if (water && !lava) return true;
      }
    }
    return false;
  });
}

// ---------------------------------------------------------------- the phases

/** Sets (x, y, z) to `state` with a click, where it holds `expect`. */
const click = ([x, y, z]: Pos, state: number, expect: number): Edit => ({ x, y, z, op: 'set', value: state << 8, expect, looseFluid: true });

/** The ticks of a phase as they run, summed. */
interface Work { ticks: number; updates: number; changed: number }

function tickOnce(run: StoreSimRun, sum: Work): void {
  const r = run.tick();
  sum.ticks++;
  sum.updates += r.updates;
  sum.changed += r.changed;
}

/** The generated permanent flows of `box` (water, no proto source), by key ascending. */
function permanentFlows(run: StoreSimRun, box: WaterBox): number[] {
  const out: number[] = [];
  reading(run, (w) => eachFluid(w, box, 'generated', FLUID_WATER, (x, y, z) => {
    if (hasFluid(run.view.store.proto(x >> 4, z >> 4)!.fluid(x & 15, y, z & 15)) || run.perm.classOf(x, y, z) !== CLASS_PERMANENT) return;
    out.push(referenceSettleKey(run.view, x, y, z));
  }));
  return out.sort((a, b) => a - b);
}

/**
 * The first `n` edits that `editsSeed` (not 0) draws: each near a generated permanent flow `EDITS_INSET` blocks or more
 * inside the interior, moved by up to 2, 1 and 2 blocks, and the 0 to `EDITS_GAP` − 1 ticks after it. Every draw comes
 * from one xorshift, so two runs draw the same edits. Exported, with `n` its own, for the tool runs that wrote
 * `restStateEdits.ts`: its list takes one draw more than `EDITS`, since it leaves one out.
 */
export function drawEdits(run: StoreSimRun, interior: WaterBox, editsSeed: number, n = EDITS): RestEdit[] {
  // `eachFluid` walks whole columns: the inset, 24 blocks, is cut from the columns' voxels.
  const inset = { x0: interior.x0 + EDITS_INSET, z0: interior.z0 + EDITS_INSET, x1: interior.x1 - EDITS_INSET, z1: interior.z1 - EDITS_INSET };
  const flows = permanentFlows(run, interior).filter((k) => {
    const [x, , z] = regionVoxelOf(run.view, k);
    return inBox(inset, x, z);
  });
  if (flows.length === 0) throw new Error('drawEdits: the interior holds no permanent flow');
  let seed = editsSeed;
  const draw = (m: number): number => {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) % m;
  };
  const out: RestEdit[] = [];
  while (out.length < n) {
    const [fx, fy, fz] = regionVoxelOf(run.view, flows[draw(flows.length)]!);
    const p: Pos = [fx + draw(5) - 2, fy + draw(3) - 1, fz + draw(5) - 2];
    if (p[1] >= EDITS_Y_MIN) out.push([...p, draw(EDITS_GAP)]);
  }
  return out;
}

/** The edits phase's clicks: at each of `edits`, stone where fluid could pass, else the block broken; then its ticks. */
function makeEdits(run: StoreSimRun, edits: readonly RestEdit[], sum: Work): void {
  for (const [x, y, z, ticks] of edits) {
    // A step still open could change the block after it is read (lava turning to rock), and the click would be refused.
    sum.changed += run.sim.closeStep();
    const v = reading(run, (w) => w.value(x, y, z));
    run.edit([click([x, y, z], isPassable(v >> 8) ? STONE : AIR, v)]);
    for (let t = ticks; t > 0; t--) tickOnce(run, sum);
  }
}

/**
 * `site`'s phases in order: `'wake'` (`wakePermanent`), one per break, `'edits'`. Each starts where the one before
 * stopped, runs until nothing is pending or `SCENARIO_REST_MAX` ticks have passed (after the last edit, in `'edits'`),
 * and is audited as it then stands; from `REST_STATE_TICKS` on none of its water may be pending (`waterPending`).
 * `workerDir` is `genRegion`'s worker bundle directory. The edits are those `editsSeed` draws (`drawEdits`); without it,
 * the site's written list, or 777's where it has none.
 */
export async function restState(site: RestSite, workerDir: string, editsSeed?: number): Promise<RestPhase[]> {
  const { seed, profile, cx0, cz0, size } = site;
  // Always generated: a tick needs the protos 4 columns out (`FluidSim`'s `classReady`), and a dump holds none of the rings
  // round the region, so water that flows on into its last columns parks there for ever (the biome region's column (28, 13)).
  const run = await storeSimRunOf({ seed, profile, cx0, cz0, w: size, h: size, workerDir, disc: null, drying: null, cache: false });
  const within = (margin: number): WaterBox => ({
    x0: 16 * (cx0 + margin), z0: 16 * (cz0 + margin), x1: 16 * (cx0 + size - margin), z1: 16 * (cz0 + size - margin),
  });
  const interior = within(REST_MARGIN);
  const phases: RestPhase[] = [];
  const phase = (name: string, start: (sum: Work) => void, offSeam: () => number = () => 0): void => {
    const sum: Work = { ticks: 0, updates: 0, changed: 0 };
    start(sum);
    let restTicks = 0;
    let waterRestTicks = 0;
    for (; run.sim.pendingCount() > 0 && restTicks < SCENARIO_REST_MAX; restTicks++) {
      // One look a water step sees all that is pending; a look at each tick took two fifths of quick's phases.
      if (restTicks % REVEAL_TICKS_WATER === 0 && waterPending(run)) waterRestTicks = restTicks + REVEAL_TICKS_WATER;
      tickOnce(run, sum);
    }
    // The audit reads the store: a step still open at the limit is committed first.
    sum.changed += run.sim.closeStep();
    const atRest = run.sim.pendingCount() === 0 && run.sim.parkedCount() === 0;
    phases.push({ phase: name, atRest, waterAtRest: waterRestTicks <= REST_STATE_TICKS, restTicks, waterRestTicks: Math.min(waterRestTicks, restTicks), ...sum, offSeam: offSeam(), audit: auditRest(run, interior) });
  };
  phase('wake', () => { wakePermanent(run, within(WAKE_MARGIN)); }, () => offSeamOf(run, interior, wholeDecorate(run.view)));
  for (const p of site.breaks) phase(`break ${p.join(' ')}`, () => run.edit([click(p, AIR, reading(run, (w) => w.value(...p)))]));
  phase('edits', (sum) => makeEdits(run, editsSeed === undefined && site.edits !== undefined ? site.edits : drawEdits(run, interior, editsSeed ?? 777), sum));
  assertDecoratedReads(run, `restState ${site.label}`);
  return phases;
}

// ---------------------------------------------------------------- the small fixtures

const SOURCE = (AIR << 8) | WATER_SOURCE;

/**
 * A staircase down along x (z 0, one block every 2) from a permanent source (0, 12, 0) to a permanent sink (14, 4, 0),
 * its 12th step (12, 6, 0) also under the one-block pond F (12, 8, −1), which is small water. From x 12 on the stairs
 * are small water too. With `plug`, stone at x 11 keeps the permanent stream from that step as generated.
 */
function stairs(plug: boolean): SimWorld {
  const w = createSimWorld({ x0: -16, y0: -4, z0: -16, w: 48, h: 24, d: 48 }, () => STONE);
  for (let x = 0; x <= 14; x++) for (let y = 12 - (x >> 1); y <= 13; y++) w.setBlock(x, y, 0, AIR);
  w.setFluid(0, 12, 0, WATER_SOURCE).setFluid(12, 8, -1, WATER_SOURCE).setFluid(14, 4, 0, WATER_SOURCE);
  if (plug) for (let y = 7; y <= 13; y++) w.setBlock(11, y, 0, STONE);
  w.generate();
  w.classOf = (x, y, z) => (z === -1 || (x >= 12 && !(x === 14 && y === 4 && z === 0)) ? CLASS_FINITE : CLASS_PERMANENT);
  return w;
}

/**
 * The pump (SP7f spec §7.3): F taken, the permanent stream refills (12, 6, 0) with its generated byte, so it reads as
 * small water again and shares itself out, for ever.
 */
export function pumpScenario(): SimScenario {
  const w = stairs(false);
  return { name: 'pumpScenario', world: w, edits: [[click([12, 8, -1], AIR, SOURCE)]], seeds: [], meta: { box: bandOf(w) } };
}

/**
 * The stall (SP7f spec §7.3): F taken, then the plug broken. The stream arrives at (12, 6, 0), where the byte it writes
 * is the generated one. At version 10 it pumps there, as `pumpScenario` does; with no distance limit, a voxel still read
 * as small would not feed, and the stairs below would stay dry.
 */
export function stallScenario(): SimScenario {
  const w = stairs(true);
  const plug = [7, 8, 9, 10, 11, 12, 13].map((y) => click([11, y, 0], AIR, STONE << 8));
  return { name: 'stallScenario', world: w, edits: [[click([12, 8, -1], AIR, SOURCE)], plug], seeds: [], meta: { box: bandOf(w) } };
}

/**
 * The mixed pool (SP7f spec §7.2): a channel (x 0 … 4, y 1, z 0) between a small source F (0, 1, 0) and a permanent one
 * P (4, 1, 0), in rock. P walled, a run dug from the channel (down at x 3, then east), F walled: nothing permanent is
 * left, so no permanent water may run in the new run.
 */
export function mixedPoolScenario(): SimScenario {
  const w = createSimWorld({ x0: -16, y0: -8, z0: -16, w: 32, h: 16, d: 32 }, () => STONE);
  for (let x = 1; x <= 3; x++) w.setBlock(x, 1, 0, AIR);
  w.setFluid(0, 1, 0, WATER_SOURCE).setFluid(4, 1, 0, WATER_SOURCE);
  w.generate();
  w.classOf = (x) => (x <= 1 ? CLASS_FINITE : CLASS_PERMANENT);
  const dig: Edit[] = [];
  for (let y = 0; y >= -5; y--) dig.push(click([3, y, 0], AIR, STONE << 8));
  for (let x = 4; x <= 12; x++) dig.push(click([x, -5, 0], AIR, STONE << 8));
  return {
    name: 'mixedPoolScenario', world: w, edits: [[click([4, 1, 0], STONE, SOURCE)], dig, [click([0, 1, 0], STONE, SOURCE)]], seeds: [],
    meta: { box: bandOf(w) },
  };
}

/** One edit step of a fixture, run to rest. */
export interface FixtureStep {
  /** Nothing pending or parked at its end. */
  readonly atRest: boolean;
  readonly ticks: number;
  /** The values it wrote. */
  readonly writes: number;
  /** At its end, the voxels that differ from generation and hold permanent water (bit 7 clear). */
  readonly changedPermanent: number;
}

/** Runs `s`'s edit steps on the tick engine, each for at most `limit` ticks; the next starts where it stopped. */
export function restFixture(s: SimScenario, limit: number): FixtureStep[] {
  const w = s.world;
  const [x0, y0, z0, x1, y1, z1] = s.meta.box;
  let writes = 0;
  const sim = createScenarioSim(s, () => { writes++; });
  return s.edits.map((step) => {
    writes = 0;
    for (const e of step) applyScenarioEdit(w, sim, e);
    let ticks = 0;
    for (; sim.pendingCount() > 0 && ticks < limit; ticks++) sim.tick();
    const atRest = sim.pendingCount() === 0 && sim.parkedCount() === 0;
    let changedPermanent = 0;
    for (let y = y0; y < y1; y++) {
      for (let z = z0; z < z1; z++) {
        for (let x = x0; x < x1; x++) {
          const v = w.value(x, y, z);
          if (v !== w.generated(x, y, z) && isWater(v) && (v & FLUID_FINITE) === 0) changedPermanent++;
        }
      }
    }
    return { atRest, ticks, writes, changedPermanent };
  });
}
