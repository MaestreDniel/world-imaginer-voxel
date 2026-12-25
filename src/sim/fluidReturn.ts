/**
 * When permanent fluid comes back into a voxel that an edit emptied (SP7e spec §6.4): a voxel generated as a source
 * holds its generated fluid again, in the edit itself, only if
 * - (a) it is **a spring's own voxel** (`springOwnVoxel`): no tick could bring that source back. It asks no class, so it
 *   works while the classes are unknown; or
 * - (b) one of its 6 neighbours holds a **standing permanent source of the same kind** once the batch is done.
 *
 * Else it is left dry, so a room closed under the sea stays dry when a block in it is broken. Over a batch
 * (`fluidReturns`) a source that the batch takes away does not count, and the cells that come back are found from the
 * outside in: first those that touch a source the batch leaves standing, then those that touch one that came back, so
 * the order of the edits cannot change the answer. A class that is unknown counts as no source: a voxel of water stays
 * dry, and the ticks bring water in later. No tick can bring a source of lava back, so a voxel of lava that such a class
 * alone leaves dry refuses the whole batch (`'regenerating'`). `edits.ts` asks, by `returnRules`, once a batch is known
 * to be valid.
 */
import { MIN_Y } from '../core/constants';
import { localY, SECTION_VOXELS, sectionKey, sectionY, voxelIndex, yInWorld } from '../core/coords';
import { FLUID_LAVA, FLUID_NONE, fluidFalling, fluidLevel, fluidType } from '../world/blocks/fluid';
import { AIR, FLUID_MODE } from '../world/blocks/index';
import { FLUID_MODE_BLOCK } from '../world/blocks/kinds';
import { CLASS_MISSING, CLASS_PERMANENT } from './permanence';

/** Rule (a) may bring a cell's fluid back: it is a spring's own voxel. */
export const RETURN_OWN = 1;
/** Rule (b) may: it touches a standing permanent source. */
export const RETURN_TOUCH = 2;

/** The generated world at a voxel; `value` −1 where it is not known. */
export interface GeneratedRead {
  value(x: number, y: number, z: number): number;
  cave(x: number, y: number, z: number): number;
}

/** The cells a batch leaves empty, each once, and which rules may bring its fluid back (`RETURN_*` bits): the first `n`. */
export interface EmptiedCells {
  readonly n: number;
  readonly x: Int32Array;
  readonly y: Int32Array;
  readonly z: Int32Array;
  readonly rules: Uint8Array;
}

/** What `fluidReturns` reads. */
export interface ReturnRead {
  /** The value once the batch is done, before any return; −1 unknown. */
  value(x: number, y: number, z: number): number;
  /** The generated value; −1 unknown. */
  generated(x: number, y: number, z: number): number;
  /** Whether (x, y, z) is a spring's own voxel (`springOwnVoxel`). */
  ownSpring(x: number, y: number, z: number): boolean;
  /** The class of the generated source standing there: `CLASS_PERMANENT`, `CLASS_FINITE` or `CLASS_MISSING`. */
  standingClass(x: number, y: number, z: number): number;
}

/** The 6 neighbours' offsets (dx, dy, dz each). */
const SIDES = [-1, 0, 0, 1, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, -1, 0, 0, 1] as const;

/** A voxel's key, for y −64 … 319. */
const voxelKey = (x: number, y: number, z: number): number =>
  sectionKey(x >> 4, z >> 4, sectionY(y)) * SECTION_VOXELS + voxelIndex(x & 15, localY(y), z & 15);

/** The type of the source fluid byte `f` holds (level 0, not falling), `FLUID_NONE` when it holds none. */
const sourceType = (f: number): number => (fluidLevel(f) === 0 && !fluidFalling(f) ? fluidType(f) : FLUID_NONE);

/** The type of the source that value `v` holds in air, `FLUID_NONE` for any other value (−1 included). */
export const airSourceType = (v: number): number => (v >= 0 && v >>> 8 === AIR ? sourceType(v & 0xFF) : FLUID_NONE);

/**
 * Whether (x, y, z) is a spring's own voxel (§6.4): generated as a source, outside the caves (cave byte 0), and with
 * rock (`FLUID_MODE` block; below the world counts) generated above and below. A one-high slit of lake or sea water
 * under rock passes too: a wrong hit only refills.
 */
export function springOwnVoxel(g: GeneratedRead, x: number, y: number, z: number): boolean {
  const rock = (vy: number): boolean => {
    if (vy < MIN_Y) return true;
    const v = g.value(x, vy, z);
    return v >= 0 && FLUID_MODE[v >>> 8] === FLUID_MODE_BLOCK;
  };
  return airSourceType(g.value(x, y, z)) !== FLUID_NONE && g.cave(x, y, z) === 0 && rock(y + 1) && rock(y - 1);
}

/**
 * 1 for each cell whose generated fluid comes back (the module comment): never one that was not generated as air with a
 * source. `'regenerating'` when a cell of lava that rule (b) may bring back, and that nothing brought back, touches a
 * standing generated source of lava whose class is unknown; it is looked for after the whole pass, so it does not hang
 * on the order either. Water never answers it.
 */
export function fluidReturns(cells: EmptiedCells, r: ReturnRead): Uint8Array | 'regenerating' {
  const { n, x, y, z, rules } = cells;
  const back = new Uint8Array(n);
  /** Each cell's generated source's type, `FLUID_NONE` where nothing can come back. */
  const types = new Uint8Array(n);
  const cellAt = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    types[i] = airSourceType(r.generated(x[i]!, y[i]!, z[i]!));
    cellAt.set(voxelKey(x[i]!, y[i]!, z[i]!), i);
  }
  /** Whether cell i touches a standing source of its type, of class `cls`, that is not a cell of the batch. */
  const touches = (i: number, cls: number): boolean => {
    for (let s = 0; s < SIDES.length; s += 3) {
      const nx = x[i]! + SIDES[s]!;
      const ny = y[i]! + SIDES[s + 1]!;
      const nz = z[i]! + SIDES[s + 2]!;
      if (!yInWorld(ny) || cellAt.has(voxelKey(nx, ny, nz))) continue;
      const v = r.value(nx, ny, nz);
      if (v < 0 || sourceType(v & 0xFF) !== types[i]) continue;
      const g = r.generated(nx, ny, nz);
      if (g >= 0 && (g & 0xFF) === (v & 0xFF) && r.standingClass(nx, ny, nz) === cls) return true;
    }
    return false;
  };
  /** The cells that came back, whose neighbours are still to be looked at. */
  const queue: number[] = [];
  for (let i = 0; i < n; i++) {
    if (types[i] === FLUID_NONE) continue;
    const own = (rules[i]! & RETURN_OWN) !== 0 && r.ownSpring(x[i]!, y[i]!, z[i]!);
    if (!own && ((rules[i]! & RETURN_TOUCH) === 0 || !touches(i, CLASS_PERMANENT))) continue;
    back[i] = 1;
    queue.push(i);
  }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!;
    for (let s = 0; s < SIDES.length; s += 3) {
      const ny = y[i]! + SIDES[s + 1]!;
      if (!yInWorld(ny)) continue;
      const j = cellAt.get(voxelKey(x[i]! + SIDES[s]!, ny, z[i]! + SIDES[s + 2]!));
      if (j === undefined || back[j] === 1 || types[j] !== types[i] || (rules[j]! & RETURN_TOUCH) === 0) continue;
      back[j] = 1;
      queue.push(j);
    }
  }
  for (let i = 0; i < n; i++) {
    if (back[i] === 0 && types[i] === FLUID_LAVA && (rules[i]! & RETURN_TOUCH) !== 0 && touches(i, CLASS_MISSING)) return 'regenerating';
  }
  return back;
}
