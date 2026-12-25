/**
 * What a batch of edits wakes (SP7e spec §6.2): nothing where no fluid is near. Fluid is water or lava, and it counts
 * where a voxel holds it now, after the edit, or held it before.
 * - An edited voxel wakes **its 7 voxels** (itself and its 6 neighbours) where some fluid lies within 2 steps of it, the
 *   25 voxels at |dx| + |dy| + |dz| ≤ 2: an edit moves the fluid of the voxel or of a neighbour, and what a neighbour
 *   does hangs on the voxels beside it.
 * - It asks **`wakeSet`** (SP7f spec §7.4: the fluid whose drop search reads the voxel), for water and for lava, where
 *   what it lets through or the proto source standing there changed, and some fluid lies in the wider set's reach, water's:
 *   |dx| + |dz| ≤ 4 on its layer or the one above (lava's is 2, SP7e spec §9.3).
 *
 * So an old dry pocket 3 or more steps from an edit, beside old water, may not wake by it; it wakes when touched nearer.
 *
 * **Sections.** What is known is kept per 16³ section, made as the batch reaches them, never over one box round the
 * batch: a move's source and target may lie far apart. A section the world calls free of fluid (`SimAccess.fluidFree`)
 * is not read, and the edits of a section are skipped with no look of their own when it and the 26 around it are free and
 * the batch took no fluid out of them. Else each voxel is read for its fluid once at most.
 *
 * The visits come edit by edit in the batch's order, each its 7 and then its wider set: the engine's queue keeps the
 * order in which voxels ask (`fluidSim.ts`, "The queue"), so it must not hang on the sections.
 */
import { MIN_Y } from '../core/constants';
import { sectionKey } from '../core/coords';
import { FLUID_LAVA, hasFluid } from '../world/blocks/fluid';
import { isPassable } from '../world/blocks/fluidRules';
import { FLUID_MODE } from '../world/blocks/index';
import type { StepWorld } from './fluidSim';
import { wakeSet } from './localFlow';
import { standingProto } from './simReader';

// Imported values are read through top-level aliases (hot module: vitest turns an import binding into a getter).
const Y_MIN = MIN_Y;
const SECTION_KEY = sectionKey;
const LAVA = FLUID_LAVA;
const HAS_FLUID = hasFluid;
const PASSABLE = isPassable;
const MODES = FLUID_MODE;
const STANDING = standingProto;
const WAKE_SET = wakeSet;

/** A column's sections and a section's voxels. */
const SECTIONS = 24;
const SECTION_VOXELS = 4096;
/** A voxel's mark: not read yet (0), no fluid, fluid now or before the batch. */
const DRY = 1;
const FLUID = 2;

/** The offsets (dx, dy, dz each) within 2 steps: 25 voxels, the nearest first. */
const NEAR = offsets((dx, dy, dz) => Math.abs(dx) + Math.abs(dy) + Math.abs(dz) <= 2);
/** `wakeSet`'s own reach for water, lava's inside it: 41 voxels on the layer and 41 on the one above, the nearest first. */
const WIDE = offsets((dx, dy, dz) => (dy === 0 || dy === 1) && Math.abs(dx) + Math.abs(dz) <= 4);

function offsets(within: (dx: number, dy: number, dz: number) => boolean): Int8Array {
  const out: Array<[number, number, number]> = [];
  for (let dy = -2; dy <= 2; dy++) for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) if (within(dx, dy, dz)) out.push([dx, dy, dz]);
  const steps = (o: readonly [number, number, number]): number => Math.abs(o[0]) + Math.abs(o[1]) + Math.abs(o[2]);
  return Int8Array.from(out.sort((a, b) => steps(a) - steps(b)).flat());
}

/** Changed voxels, each once, and the value each held before the batch (`state << 8 | fluid`): the first `n` of each array. */
export interface EditedVoxels {
  readonly n: number;
  readonly x: Int32Array;
  readonly y: Int32Array;
  readonly z: Int32Array;
  readonly before: Uint32Array;
}

/** What the batch knows of a section. */
class Section {
  readonly cx: number;
  readonly cz: number;
  readonly sy: number;
  /** The world holds no fluid here now (`fluidFree`; true too over and under the world, where nothing lies). */
  readonly free: boolean;
  /** The voxels' marks, made at the first one. */
  marks: Uint8Array | null = null;
  /** Some edited voxel in it held fluid before the batch: a mark is `FLUID`, whatever `free` says. */
  had = false;
  /** The 27 sections round it, itself the 14th, by (dy + 1) · 9 + (dz + 1) · 3 + dx + 1; filled as they are asked for. */
  readonly around: Array<Section | null> = new Array<Section | null>(27).fill(null);
  /** No fluid in reach of any of its voxels; null: not asked yet. */
  dry: boolean | null = null;

  constructor(cx: number, cz: number, sy: number, free: boolean) {
    this.cx = cx;
    this.cz = cz;
    this.sy = sy;
    this.free = free;
  }
}

/** The fluid near a batch's voxels. */
class FluidNear {
  readonly w: StepWorld;
  readonly sections = new Map<number, Section>();

  constructor(w: StepWorld) { this.w = w; }

  section(cx: number, cz: number, sy: number): Section {
    // `sectionKey` leaves 32 to a column: −1 and 24, the layers just outside the world, are moved up by one with the rest.
    const key = SECTION_KEY(cx, cz, sy + 1);
    let s = this.sections.get(key);
    if (s === undefined) {
      s = new Section(cx, cz, sy, sy < 0 || sy >= SECTIONS || this.w.fluidFree?.(cx, cz, sy) === true);
      this.sections.set(key, s);
    }
    return s;
  }

  around(s: Section, i: number): Section {
    return s.around[i] ??= this.section(s.cx + (i % 3) - 1, s.cz + (Math.floor(i / 3) % 3) - 1, s.sy + Math.floor(i / 9) - 1);
  }

  /** Whether no voxel of `s` has fluid in reach, by its sections alone: each reach is 4 sideways and 2 up and down. */
  dry(s: Section): boolean {
    if (s.dry !== null) return s.dry;
    let dry = true;
    for (let i = 0; i < 27 && dry; i++) {
      const a = this.around(s, i);
      dry = a.free && !a.had;
    }
    return (s.dry = dry);
  }

  /** Whether some voxel at `reach`'s offsets from (x, y, z), a voxel of `s`, holds fluid or did before the batch. */
  within(s: Section, x: number, y: number, z: number, reach: Int8Array): boolean {
    for (let o = 0; o < reach.length; o += 3) {
      const vx = x + reach[o]!;
      const vy = y + reach[o + 1]!;
      const vz = z + reach[o + 2]!;
      const a = this.around(s, (((vy - Y_MIN) >> 4) - s.sy + 1) * 9 + ((vz >> 4) - s.cz + 1) * 3 + (vx >> 4) - s.cx + 1);
      if (a.free && !a.had) continue;
      const marks = a.marks ??= new Uint8Array(SECTION_VOXELS);
      const i = (((vy - Y_MIN) & 15) << 8) | ((vz & 15) << 4) | (vx & 15);
      let m = marks[i]!;
      if (m === 0) {
        const v = a.free ? -1 : this.w.value(vx, vy, vz);
        m = marks[i] = v >= 0 && HAS_FLUID(v & 0xFF) ? FLUID : DRY;
      }
      if (m === FLUID) return true;
    }
    return false;
  }
}

/** Calls `visit` for every voxel the batch wakes; a voxel may come more than once. Returns the calls. */
export function wakeBatch(w: StepWorld, b: EditedVoxels, visit: (x: number, y: number, z: number) => void): number {
  const near = new FluidNear(w);
  /** The section of the voxel at hand: a batch runs through one for many voxels. */
  let s: Section | null = null;
  const sectionOf = (x: number, y: number, z: number): Section => {
    const cx = x >> 4;
    const cz = z >> 4;
    const sy = (y - Y_MIN) >> 4;
    if (s === null || s.cx !== cx || s.cz !== cz || s.sy !== sy) s = near.section(cx, cz, sy);
    return s;
  };
  for (let k = 0; k < b.n; k++) {
    if (!HAS_FLUID(b.before[k]! & 0xFF)) continue;
    const x = b.x[k]!;
    const y = b.y[k]!;
    const z = b.z[k]!;
    const a = sectionOf(x, y, z);
    a.had = true;
    (a.marks ??= new Uint8Array(SECTION_VOXELS))[(((y - Y_MIN) & 15) << 8) | ((z & 15) << 4) | (x & 15)] = FLUID;
  }
  let calls = 0;
  const wake = (x: number, y: number, z: number): void => {
    calls++;
    visit(x, y, z);
  };
  for (let k = 0; k < b.n; k++) {
    const x = b.x[k]!;
    const y = b.y[k]!;
    const z = b.z[k]!;
    const a = sectionOf(x, y, z);
    if (near.dry(a)) continue;
    if (near.within(a, x, y, z, NEAR)) {
      wake(x, y, z);
      wake(x - 1, y, z);
      wake(x + 1, y, z);
      wake(x, y - 1, z);
      wake(x, y + 1, z);
      wake(x, y, z - 1);
      wake(x, y, z + 1);
    }
    if (!near.within(a, x, y, z, WIDE)) continue;
    const before = b.before[k]!;
    const now = w.value(x, y, z);
    if (PASSABLE(now >> 8, MODES) !== PASSABLE(before >> 8, MODES) || STANDING(w, now, x, y, z) !== STANDING(w, before, x, y, z)) {
      WAKE_SET(w, x, y, z, wake);
      WAKE_SET(w, x, y, z, wake, LAVA);
    }
  }
  return calls;
}
