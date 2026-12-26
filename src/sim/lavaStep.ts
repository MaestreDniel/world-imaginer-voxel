/**
 * Lava's part of the sim's stepper (SP7e spec §9.2, §9.3), owned by the sim worker: one voxel evaluated once, over the
 * step's start for the rule and the current values for what the voxel holds. `fluidSim.ts`' `Step` calls it for a voxel of
 * lava, and for a dry one that water leaves as it is; this module writes and schedules through its hooks alone.
 * - **Endless lava** is lava's permanent kind. It takes the best offer of its neighbours by the local rule with lava's
 *   numbers (`localFlow.ts`): levels 0, 2, 4, 6, a drop looked for 2 blocks away, no source made by two others. A standing
 *   generated source keeps its byte, a held flow gives way only to a fuller offer, any other takes its offer or, with none,
 *   dries. Its bytes are `endlessLavaByte`'s, so where it was generated it leaves no entry.
 * - **Small lava** (bit 7, or generated in a small pool) is replaced by an offer at least as full (`finiteCode`), and what
 *   it held is counted (`absorb`). It does not move by itself yet.
 * - **A dry voxel** that fluid passes takes its offer. Where no lava stands above it or beside it, nothing else is read:
 *   the water's evaluations come through here too.
 * - **Water** is a wall: a voxel that holds it takes no lava, and lava does not enter it.
 * - **The clock.** Lava changes a voxel on lava's steps only (`isLavaTick`): on another one a voxel of lava, or a dry one it
 *   is offered to, asks for lava's next (`LAVA_AGAIN`).
 * - **Unchanged**, it wakes for lava's next step each neighbour whose own value would change, or hangs on a class that is
 *   missing, and does what water's step does for the flows below it (the joint).
 */
import { endlessLavaByte, FLUID_LAVA, FLUID_NONE, fluidType, volumeOf } from '../world/blocks/fluid';
import { FLUID_VALUE_DRY, isPassable, withFluid } from '../world/blocks/fluidRules';
import { FLUID_MODE } from '../world/blocks/index';
import { CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT, codeOf, finiteCode } from './flowWalk';
import type { ClassOf, StepWorld } from './fluidSim';
import type { LocalFlow } from './localFlow';
import { standingProto } from './simReader';

// Imported values are read through top-level aliases (hot module: vitest turns an import binding into a getter).
const LAVA = FLUID_LAVA;
const NONE = FLUID_NONE;
const TYPE_OF = fluidType;
const VOLUME_OF = volumeOf;
const ENDLESS = endlessLavaByte;
const PASSABLE = isPassable;
const WITH_FLUID = withFluid;
const MODES = FLUID_MODE;
const DRY = FLUID_VALUE_DRY;
const SMALL = CLASS_FINITE;
const PERMANENT = CLASS_PERMANENT;
const MISSING = CLASS_MISSING;
const CODE_OF = codeOf;
const FINITE_CODE = finiteCode;
const STANDING = standingProto;

export const LAVA_DONE = 0;
/** Schedule the voxel for lava's next step. */
export const LAVA_AGAIN = 1;
/** Data is missing: the voxel waits asleep for it. */
export const LAVA_ASLEEP = 2;

/** Which steps serve a scheduled voxel: any of water's, or lava's alone (SP7e spec §9.2). */
export type Turn = 'any' | 'lava';

export interface LavaHooks {
  /** Writes `value` and schedules the voxel, its 6 neighbours and what the change wakes. */
  put(x: number, y: number, z: number, value: number): void;
  /** The class of the generated fluid; a missing one names its column in `lacks`. */
  readonly classOf: ClassOf;
  /** The class of value v at (x, y, z); a missing one names its column in `lacks`. */
  classAt(v: number, x: number, y: number, z: number): number;
  /** The local rule for lava, over the step's start. */
  readonly flow: LocalFlow;
  readonly lacks: number[];
  /** Schedules a voxel; `next` is the value a probe found for it. */
  wake(x: number, y: number, z: number, turn: Turn, next?: number): void;
  absorb(eighths: number): void;
}

export interface LavaStep {
  /** The value the last `step` gave its voxel by the endless rule; −1 while a class is missing. */
  readonly next: number;
  /**
   * Evaluates voxel (x, y, z), `lavaTurn` in one of lava's steps: `LAVA_DONE` (written when `next` is not the value it
   * held), `LAVA_AGAIN` or `LAVA_ASLEEP`.
   */
  step(x: number, y: number, z: number, lavaTurn: boolean): number;
}

class Lava implements LavaStep {
  next = 0;
  private readonly w: StepWorld;
  private readonly h: LavaHooks;
  /** The voxel `step` evaluates, which no probe of its own evaluation wakes. */
  private ownX = 0;
  private ownY = 0;
  private ownZ = 0;
  private readonly visit = (x: number, y: number, z: number): void => this.probeAll(x, y, z);

  constructor(w: StepWorld, h: LavaHooks) {
    this.w = w;
    this.h = h;
  }

  step(x: number, y: number, z: number, lavaTurn: boolean): number {
    const { h } = this;
    this.ownX = x;
    this.ownY = y;
    this.ownZ = z;
    const v = this.w.value(x, y, z);
    this.next = v;
    if (v < 0) return LAVA_DONE;
    const lava = TYPE_OF(v & 0xFF) === LAVA;
    if (lava) {
      if (!lavaTurn) {
        if (h.classAt(v, x, y, z) !== MISSING) return LAVA_AGAIN;
        this.next = -1;
        return LAVA_ASLEEP;
      }
    } else if (!this.besideLava(x, y, z, v)) return LAVA_DONE;
    const next = lava ? this.lavaNext(x, y, z, v) : this.dryNext(x, y, z, v);
    this.next = next;
    if (next < 0) return LAVA_ASLEEP;
    if (next === v) this.probeAll(x, y, z);
    else if (!lavaTurn) return LAVA_AGAIN;
    // The joint, as water's step asks it (`Step.step`): data missing on its way, the voxel waits as it is, for that alone.
    h.lacks.length = 0;
    if (h.flow.joint(x, y, z, this.visit, h.lacks)) return LAVA_ASLEEP;
    if (next === v) return LAVA_DONE;
    if (lava && h.classAt(v, x, y, z) === SMALL) h.absorb(VOLUME_OF(v & 0xFF));
    h.put(x, y, z, next);
    return LAVA_DONE;
  }

  /** The value lava v at (x, y, z) takes by the endless rule: v when it stays, −1 when a class that decides it is missing. */
  private lavaNext(x: number, y: number, z: number, v: number): number {
    const { h } = this;
    const c = h.classAt(v, x, y, z);
    if (c === MISSING) return -1;
    if (c === PERMANENT && TYPE_OF(STANDING(this.w, v, x, y, z)) === LAVA) return v;
    const pull = h.flow.offer(x, y, z);
    if (pull < 0) return -1;
    if (c === SMALL) return pull > FINITE_CODE(v) ? v : this.endless(x, y, z, v, pull);
    if (pull > CODE_OF(v & 0xFF)) {
      const held = h.flow.held(x, y, z);
      if (held === MISSING) return -1;
      if (held === 1) return v;
    }
    return pull >= DRY ? v & ~0xFF : this.endless(x, y, z, v, pull);
  }

  /** `lavaNext` of dry voxel v, with lava above it or beside it. */
  private dryNext(x: number, y: number, z: number, v: number): number {
    const pull = this.h.flow.offer(x, y, z);
    return pull < 0 ? -1 : pull >= DRY ? v : this.endless(x, y, z, v, pull);
  }

  /** v with endless lava of value code `code` in it; −1 while the class of the lava generated there is missing. */
  private endless(x: number, y: number, z: number, v: number, code: number): number {
    const g = this.w.generated(x, y, z) & 0xFF;
    const b = ENDLESS(code, g, TYPE_OF(g) === LAVA ? this.h.classOf(x, y, z) : PERMANENT);
    return b < 0 ? -1 : WITH_FLUID(v, b);
  }

  /** Whether voxel v is dry, lets fluid through and has lava above it or on a side, as they stand now. */
  private besideLava(x: number, y: number, z: number, v: number): boolean {
    return TYPE_OF(v & 0xFF) === NONE && PASSABLE(v >> 8, MODES)
      && (this.holds(x, y + 1, z) || this.holds(x - 1, y, z) || this.holds(x + 1, y, z) || this.holds(x, y, z - 1) || this.holds(x, y, z + 1));
  }

  private holds(x: number, y: number, z: number): boolean {
    const v = this.w.value(x, y, z);
    return v >= 0 && TYPE_OF(v & 0xFF) === LAVA;
  }

  /** `probe` of the 6 neighbours of (x, y, z). What they lack is theirs: `lacks` stays the voxel's own. */
  private probeAll(x: number, y: number, z: number): void {
    const { lacks } = this.h;
    const own = lacks.length;
    this.probe(x - 1, y, z);
    this.probe(x + 1, y, z);
    this.probe(x, y - 1, z);
    this.probe(x, y + 1, z);
    this.probe(x, y, z - 1);
    this.probe(x, y, z + 1);
    lacks.length = own;
  }

  /** Wakes (x, y, z) for lava's next step when the rule would change it, or when that hangs on a missing class. */
  private probe(x: number, y: number, z: number): void {
    if (x === this.ownX && y === this.ownY && z === this.ownZ) return;
    const v = this.w.value(x, y, z);
    if (v < 0) return;
    const next = TYPE_OF(v & 0xFF) === LAVA ? this.lavaNext(x, y, z, v) : this.besideLava(x, y, z, v) ? this.dryNext(x, y, z, v) : v;
    if (next !== v) this.h.wake(x, y, z, 'lava', next);
  }
}

/** Lava's step over `w`, its writes and wake-ups through `h`. */
export function createLavaStep(w: StepWorld, h: LavaHooks): LavaStep {
  return new Lava(w, h);
}
