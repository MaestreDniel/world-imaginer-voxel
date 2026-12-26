/**
 * Lava's part of the sim's stepper (SP7e spec §9.2-§9.4, §10), owned by the sim worker: one voxel evaluated once, over the
 * step's start for the rule and the current values for what the voxel holds. `fluidSim.ts`' `Step` calls it for a voxel of
 * lava, and for a dry one that water leaves as it is; this module writes and schedules through its hooks alone.
 * - **Endless lava** is lava's permanent kind. It takes the best offer of its neighbours by the local rule with lava's
 *   numbers (`localFlow.ts`): levels 0, 2, 4, 6, a drop looked for 2 blocks away, no source made by two others. A standing
 *   generated source keeps its byte, a held flow gives way only to a fuller offer, any other takes its offer or, with none,
 *   dries. Its bytes are `endlessLavaByte`'s, so where it was generated it leaves no entry.
 * - **Small lava** (bit 7, or generated in a small pool) is replaced by an offer at least as full (`finiteCode`), and what
 *   it held is counted (`absorb`). Else it moves (`planLava`, over the current values): it falls into a voxel below that is
 *   dry or small lava under 8/8, or whole into endless lava, which counts it too; then it shares what is left, an eighth at
 *   a time, with the sides that are dry or small lava. It looks for no edge and has no drain map, and it never dries. Its
 *   bytes have bit 7, bit 6 clear, and are falling while the voxel below has room. Where nothing moves, only a wrong
 *   falling bit of lava that already has bit 7 is written, so an untouched pool keeps its bytes. Every move lowers its
 *   volume, its height or the sum of its squared volumes, in that order, so it comes to rest (the spec's proof).
 * - **A dry voxel** that fluid passes takes its offer. Where no lava stands above it or beside it, nothing else is read:
 *   the water's evaluations come through here too.
 * - **Water** is a wall: a voxel that holds it takes no lava, and lava does not enter it.
 * - **Beside water** (§10.1, §10.2), on one of its 4 sides or above it, the lava turns to rock and the water stays whole:
 *   lava that stands to obsidian, any other to cobblestone (`hardensTo`). Lava and water react only in air or in a
 *   `displace` state, not in a ladder's voxel. Whether water touches and which rock forms are read from the step's start,
 *   so the order inside a step cannot change them; how much small lava went is read as it is written (`harden`). Lava that
 *   came into its voxel during the step, which the start does not show, reacts at the next one.
 * - **Over water** (§10.1, §10.2), with none beside it or above it, the lava turns the voxel of water right below it to
 *   stone, on lava's steps only, as it stands for lava that moves down. It goes by place: the flow rules treat water as a
 *   wall and would never offer lava a fall there. The start shows what touches; water that has gone since is not turned, and
 *   the small water that is lost is read as it is written (`petrify`).
 * - **Water comes first** into a dry voxel (§10.2). Lava does not enter one that water is about to enter
 *   (`waterWouldEnter`): endless lava leaves it dry, small lava plans its move again as if it were closed. The lava wakes
 *   that voxel and the water above it and beside it, and asks again at its next step; by then the water has come in or
 *   something else has moved, so it comes to rest.
 * - **The clock.** Lava moves on lava's steps only (`isLavaTick`): on another one a voxel of lava looks for water alone, and
 *   it, or a dry one lava is offered to, asks for lava's next (`LAVA_AGAIN`).
 * - **Unchanged**, it wakes for lava's next step each neighbour whose own value would change, or hangs on a class that is
 *   missing, and does what water's step does for the flows below it (the joint).
 */
import { endlessLavaByte, FLUID_FINITE, FLUID_LAVA, FLUID_NONE, FLUID_WATER, fluidType, packFluid, volumeOf } from '../world/blocks/fluid';
import { FLUID_VALUE_DRY, isPassable, shareEighths, withFluid } from '../world/blocks/fluidRules';
import { AIR, COBBLESTONE, FLUID_MODE, OBSIDIAN, STONE } from '../world/blocks/index';
import { FLUID_MODE_DISPLACE } from '../world/blocks/kinds';
import { CLASS_FINITE, CLASS_MISSING, CLASS_PERMANENT, codeOf, finiteCode } from './flowWalk';
import type { ClassOf, StepWorld } from './fluidSim';
import type { LocalFlow } from './localFlow';
import { LAVA_SHARE_EIGHTHS } from './simLimits';
import { standingProto } from './simReader';

// Imported values are read through top-level aliases (hot module: vitest turns an import binding into a getter).
const LAVA = FLUID_LAVA;
const WATER = FLUID_WATER;
const NONE = FLUID_NONE;
const TYPE_OF = fluidType;
const VOLUME_OF = volumeOf;
const ENDLESS = endlessLavaByte;
const PASSABLE = isPassable;
const WITH_FLUID = withFluid;
const MODES = FLUID_MODE;
const DISPLACE = FLUID_MODE_DISPLACE;
const EMPTY = AIR;
const STOOD = OBSIDIAN;
const RAN = COBBLESTONE;
const SUNK = STONE;
const DRY = FLUID_VALUE_DRY;
const SMALL = CLASS_FINITE;
const PERMANENT = CLASS_PERMANENT;
const MISSING = CLASS_MISSING;
const CODE_OF = codeOf;
const FINITE_CODE = finiteCode;
const STANDING = standingProto;
const FINITE = FLUID_FINITE;
const PACK = packFluid;
const SHARE = shareEighths;
const SHARE_SIZE: number = LAVA_SHARE_EIGHTHS;
/** Small lava's sides in the order W, E, N, S (−x, +x, −z, +z), and `shareEighths`' index of each (N, E, S, W). */
const SIDE_DX = [-1, 1, 0, 0] as const;
const SIDE_DZ = [0, 0, -1, 1] as const;
const SHARE_SIDE = [3, 1, 0, 2] as const;
/** What a voxel is to small lava (`Lava.takes`), where it is not its eighths, 0 … 8. */
const CLOSED = -1;
const TAKES_ALL = -2;
const UNKNOWN = -3;
/** What `Lava.move` and `Lava.sink` did: nothing, wrote, nothing for want of a class, or nothing as water comes first. */
const STAYED = 0;
const MOVED = 1;
const WAITS = 2;
const HELD = 3;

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
  /** A voxel's value at the step's start; −1 as `value`. */
  start(x: number, y: number, z: number): number;
  /** Counts small lava that turned to rock. */
  harden(eighths: number): void;
  /** Counts small water that turned to stone. */
  petrify(eighths: number): void;
  /** Whether water is about to enter dry voxel (x, y, z): 1, 0, or `CLASS_MISSING`, whose columns are then in `lacks`. */
  waterWouldEnter(x: number, y: number, z: number): number;
}

export interface LavaStep {
  /**
   * The value the last `step` gave its voxel: the endless rule's, what small lava's move left, or the rock the lava turned
   * to. While a class is missing: −1 where the rule itself lacks it, or the lava its own (which rock it turns to goes by
   * it); the voxel's own value where small lava's move or the water below it does; the lava it would take where that of
   * water that may come first does.
   */
  readonly next: number;
  /**
   * Evaluates voxel (x, y, z), `lavaTurn` in one of lava's steps: `LAVA_DONE` (the voxel written when `next` is not the
   * value it held), `LAVA_AGAIN` or `LAVA_ASLEEP`.
   */
  step(x: number, y: number, z: number, lavaTurn: boolean): number;
}

// `planLava`'s scratch: the sides and what each is given, in shares and in `shareEighths`' order.
const shareSides = new Int32Array(4);
const shareGiven = new Int32Array(4);

/**
 * The move of small lava of `n` eighths (SP7e spec §9.4), planned: first the fall, min(n, 8 − `below`), then shares of
 * `LAVA_SHARE_EIGHTHS`, each to the emptiest side while it holds at least two shares less than what is left here, ties W,
 * E, N, S. `below` is the eighths under it, 0 … 8, `sides` those beside it, W, E, N, S; −1 closed. Writes into `out` the
 * eighths that go down, W, E, N and S, and answers those that stay.
 */
export function planLava(n: number, below: number, sides: Int32Array, out: Int32Array): number {
  const fall = below >= 0 ? Math.min(n, 8 - below) : 0;
  out[0] = fall;
  let kept = n - fall;
  for (let i = 0; i < 4; i++) shareSides[SHARE_SIDE[i]!] = sides[i]! < 0 ? -1 : Math.ceil(sides[i]! / SHARE_SIZE);
  SHARE(Math.floor(kept / SHARE_SIZE), shareSides, shareGiven);
  for (let i = 0; i < 4; i++) {
    const given = shareGiven[SHARE_SIDE[i]!]! * SHARE_SIZE;
    out[1 + i] = given;
    kept -= given;
  }
  return kept;
}

/**
 * The rock that lava of fluid byte `byte` turns to beside water (SP7e spec §10.1): obsidian where it stands, an endless
 * source or small lava of 4/8 or more that is not falling; else cobblestone.
 */
export function hardensTo(byte: number, endless: boolean): number {
  const falling = (byte & 8) !== 0;
  return !falling && VOLUME_OF(byte) >= (endless ? 8 : 4) ? STOOD : RAN;
}

/** Whether value v holds fluid `type` that reacts: in air, or in a state that fluid washes away. */
function reacts(v: number, type: number): boolean {
  return v >= 0 && TYPE_OF(v & 0xFF) === type && (v >> 8 === EMPTY || MODES[v >> 8] === DISPLACE);
}

class Lava implements LavaStep {
  next = 0;
  private readonly w: StepWorld;
  private readonly h: LavaHooks;
  /** The voxel `step` evaluates, which no probe of its own evaluation wakes. */
  private ownX = 0;
  private ownY = 0;
  private ownZ = 0;
  /** `move`'s plan: the sides' eighths (W, E, N, S), what `planLava` gives down and to each, and the bytes to write. */
  private readonly sides = new Int32Array(4);
  private readonly given = new Int32Array(5);
  private readonly bytes = new Int32Array(5);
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
      const s = h.start(x, y, z);
      if (reacts(s, LAVA) && this.besideWater(x, y, z)) return this.turnToRock(x, y, z, v, s);
      if (!lavaTurn) {
        if (h.classAt(v, x, y, z) !== MISSING) return LAVA_AGAIN;
        this.next = -1;
        return LAVA_ASLEEP;
      }
      const r = reacts(s, LAVA) ? this.sink(x, y - 1, z) : STAYED;
      if (r !== STAYED) return r === WAITS ? LAVA_ASLEEP : LAVA_DONE;
    } else if (!this.besideLava(x, y, z, v)) return LAVA_DONE;
    const next = lava ? this.lavaNext(x, y, z, v) : this.dryNext(x, y, z, v);
    this.next = next;
    if (next < 0) return LAVA_ASLEEP;
    if (next === v) {
      const r = lava && h.classAt(v, x, y, z) === SMALL ? this.move(x, y, z, v) : STAYED;
      if (r === MOVED) return LAVA_DONE;
      this.probeAll(x, y, z);
      if (r === WAITS) return LAVA_ASLEEP;
      if (r === HELD) return LAVA_AGAIN;
    } else if (!lavaTurn) return LAVA_AGAIN;
    // The joint, as water's step asks it (`Step.step`): data missing on its way, the voxel waits as it is, for that alone.
    h.lacks.length = 0;
    if (h.flow.joint(x, y, z, this.visit, h.lacks)) return LAVA_ASLEEP;
    if (next === v) return LAVA_DONE;
    if (!lava) {
      const water = h.waterWouldEnter(x, y, z);
      if (water === MISSING) return LAVA_ASLEEP;
      if (water === 1) {
        this.wakeWater(x, y, z);
        return LAVA_AGAIN;
      }
    }
    if (lava && h.classAt(v, x, y, z) === SMALL) h.absorb(VOLUME_OF(v & 0xFF));
    h.put(x, y, z, next);
    return LAVA_DONE;
  }

  /** Whether water that reacts stood on a side of (x, y, z) or above it at the step's start. */
  private besideWater(x: number, y: number, z: number): boolean {
    const { h } = this;
    return reacts(h.start(x - 1, y, z), WATER) || reacts(h.start(x + 1, y, z), WATER) || reacts(h.start(x, y, z - 1), WATER)
      || reacts(h.start(x, y, z + 1), WATER) || reacts(h.start(x, y + 1, z), WATER);
  }

  /** Lava v at (x, y, z), s at the step's start, turns to the rock s names; it waits while the class of s is missing. */
  private turnToRock(x: number, y: number, z: number, v: number, s: number): number {
    const { h } = this;
    const c = h.classAt(s, x, y, z);
    if (c === MISSING) {
      this.next = -1;
      return LAVA_ASLEEP;
    }
    if (h.classAt(v, x, y, z) === SMALL) h.harden(VOLUME_OF(v & 0xFF));
    this.next = hardensTo(s & 0xFF, c === PERMANENT) << 8;
    h.put(x, y, z, this.next);
    return LAVA_DONE;
  }

  /**
   * Water at (x, y, z), right below lava, turns to stone when it reacts, at the step's start and still (`MOVED`);
   * `WAITS` while its class is missing.
   */
  private sink(x: number, y: number, z: number): number {
    const { h } = this;
    const v = this.w.value(x, y, z);
    if (!reacts(v, WATER) || !reacts(h.start(x, y, z), WATER)) return STAYED;
    const c = h.classAt(v, x, y, z);
    if (c === MISSING) return WAITS;
    if (c === SMALL) h.petrify(VOLUME_OF(v & 0xFF));
    h.put(x, y, z, SUNK << 8);
    return MOVED;
  }

  /** Wakes dry voxel (x, y, z), which lava leaves to water, and all the water above it and beside it. */
  private wakeWater(x: number, y: number, z: number): void {
    this.h.wake(x, y, z, 'any');
    this.wakeWet(x, y + 1, z);
    for (let i = 0; i < 4; i++) this.wakeWet(x + SIDE_DX[i]!, y, z + SIDE_DZ[i]!);
  }

  private wakeWet(x: number, y: number, z: number): void {
    const v = this.w.value(x, y, z);
    if (v >= 0 && TYPE_OF(v & 0xFF) === WATER) this.h.wake(x, y, z, 'any');
  }

  /**
   * The move of small lava v at (x, y, z) (the module comment), planned whole and then written: down, W, E, N, S, then the
   * voxel itself, whose value `next` then holds. `WAITS`, with nothing written, while the class of lava below it, beside
   * it, or below a voxel it would write is missing, or one that decides whether water comes first; `HELD` when nothing is
   * written and water comes first somewhere.
   */
  private move(x: number, y: number, z: number, v: number): number {
    const { h, sides, given, bytes } = this;
    const n = VOLUME_OF(v & 0xFF);
    let below = this.takes(x, y - 1, z);
    if (below === UNKNOWN) return WAITS;
    let room = 0;
    let kept = 0;
    /** The targets asked about water, and those it is about to enter, which count as closed: bit 0 below, then W, E, N, S. */
    let asked = 0;
    let wet = 0;
    for (let again = true; again;) {
      again = false;
      if ((wet & 1) !== 0) below = CLOSED;
      room = below === TAKES_ALL ? 0 : below;
      // The sides are asked only when the fall leaves something to share.
      const shares = n - (room < 0 ? 0 : 8 - room) >= 2 * SHARE_SIZE;
      for (let i = 0; i < 4; i++) {
        const side = shares && (wet & (2 << i)) === 0 ? this.takes(x + SIDE_DX[i]!, y, z + SIDE_DZ[i]!) : CLOSED;
        if (side === UNKNOWN) return WAITS;
        sides[i] = side === TAKES_ALL ? CLOSED : side;
      }
      kept = planLava(n, room, sides, given);
      // A dry target that water is about to enter is closed, and the plan made again without it.
      for (let k = 0; k < 5; k++) {
        if (given[k] === 0 || (asked & (1 << k)) !== 0 || (k === 0 ? below : sides[k - 1]) !== 0) continue;
        const water = k === 0 ? h.waterWouldEnter(x, y - 1, z) : h.waterWouldEnter(x + SIDE_DX[k - 1]!, y, z + SIDE_DZ[k - 1]!);
        if (water === MISSING) return WAITS;
        asked |= 1 << k;
        if (water === 0) continue;
        wet |= 1 << k;
        again = true;
      }
    }
    for (let k = 0; k < 5; k++) {
      bytes[k] = -1;
      if (given[k] === 0 || (k === 0 && below === TAKES_ALL)) continue;
      const falls = k === 0 ? this.falls(x, y - 1, z) : this.falls(x + SIDE_DX[k - 1]!, y, z + SIDE_DZ[k - 1]!);
      if (falls === MISSING) return WAITS;
      bytes[k] = PACK(LAVA, 8 - (k === 0 ? room : sides[k - 1]!) - given[k]!, falls === 1, false, true);
    }
    for (let k = 0; k < 5; k++) {
      if ((wet & (1 << k)) === 0) continue;
      if (k === 0) this.wakeWater(x, y - 1, z);
      else this.wakeWater(x + SIDE_DX[k - 1]!, y, z + SIDE_DZ[k - 1]!);
    }
    // What stays has no room below it: the fall took all that fitted, or water comes there first. Unmoved, only a falling
    // bit the sim wrote is mended.
    if (kept === n && ((v & FINITE) === 0 || (v & 8) === 0)) return wet === 0 ? STAYED : HELD;
    if (below === TAKES_ALL) h.absorb(given[0]!);
    if (bytes[0]! >= 0) this.fill(x, y - 1, z, bytes[0]!);
    for (let i = 0; i < 4; i++) if (bytes[1 + i]! >= 0) this.fill(x + SIDE_DX[i]!, y, z + SIDE_DZ[i]!, bytes[1 + i]!);
    this.next = kept === 0 ? v & ~0xFF : WITH_FLUID(v, PACK(LAVA, 8 - kept, false, false, true));
    h.put(x, y, z, this.next);
    return MOVED;
  }

  /** Writes fluid byte `b` into (x, y, z). */
  private fill(x: number, y: number, z: number, b: number): void {
    this.h.put(x, y, z, WITH_FLUID(this.w.value(x, y, z), b));
  }

  /**
   * What (x, y, z) is to small lava now: the eighths it holds, 0 when dry and open; `TAKES_ALL` for endless lava,
   * `CLOSED` for what lets none in, water included, `UNKNOWN` for lava of a missing class.
   */
  private takes(x: number, y: number, z: number): number {
    const v = this.w.value(x, y, z);
    if (v < 0 || !PASSABLE(v >> 8, MODES)) return CLOSED;
    const type = TYPE_OF(v & 0xFF);
    if (type === NONE) return 0;
    if (type !== LAVA) return CLOSED;
    const c = this.h.classAt(v, x, y, z);
    return c === SMALL ? VOLUME_OF(v & 0xFF) : c === MISSING ? UNKNOWN : TAKES_ALL;
  }

  /** Whether the voxel below (x, y, z) has room for small lava: 1, 0, or `CLASS_MISSING`. */
  private falls(x: number, y: number, z: number): number {
    const below = this.takes(x, y - 1, z);
    return below === UNKNOWN ? MISSING : below === TAKES_ALL || (below >= 0 && below < 8) ? 1 : 0;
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
